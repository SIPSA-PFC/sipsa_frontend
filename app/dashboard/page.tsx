"use client";
import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  useBairros,
  useCasos,
  useCidadeCasos,
  useDashboard,
  useOvitrampas,
  usePrevisao,
  useRequireAuth,
} from "../lib/hooks";
import {
  INPUT_LABEL,
  LAGS,
  MAX_HORIZON,
  riskColor,
  riskLabel,
  weekLabel,
  type InputType,
  type Lag,
} from "../lib/api";
import { ErrorBadge, Field, ForecastNotice, RiskBadge, selectClass, Spinner, TopNav } from "../components/ui";

const DashboardMap = dynamic(() => import("../components/dashboard-map"), { ssr: false });

const shortWeek = (w: { epi_year: number; epi_week: number }) =>
  `S${String(w.epi_week).padStart(2, "0")}/${String(w.epi_year).slice(2)}`;

const lagText = (lag: Lag) =>
  lag === 1 ? "1 (semana anterior)" : `${lag} (semanas ${lag}–${lag - 2} antes)`;

const Page = () => {
  const authed = useRequireAuth();

  // ── Filtros ───────────────────────────────────────────────────────────────
  const [chosenNeighborhood, setNeighborhoodId] = useState<number | null>(null);
  const [asOf, setAsOf] = useState<string>(""); // "" = semana completa mais recente
  const [inputType, setInputType] = useState<InputType>("edi");
  const [lag, setLag] = useState<Lag>(6);
  const [chosenNWeeks, setNWeeks] = useState<number>(MAX_HORIZON[6]);

  const maxHorizon = MAX_HORIZON[lag];
  const nWeeks = Math.min(chosenNWeeks, maxHorizon); // lag menor alcança menos semanas

  // ── Dados ─────────────────────────────────────────────────────────────────
  const bairros = useBairros(authed);
  const cidade = useCidadeCasos({}, authed); // todas as semanas, para o seletor de semana
  const asOfParam = asOf || undefined;
  const dashboard = useDashboard({ inputType, lag, asOf: asOfParam }, authed);

  const sortedBairros = useMemo(
    () => [...(bairros.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [bairros.data]
  );
  const neighborhoodId = chosenNeighborhood ?? sortedBairros[0]?.id ?? null;

  // O histórico termina na semana de referência: sem as_of, na que o dashboard usou
  // (ou, se o dashboard falhar, por exemplo sem modelo treinado, na última semana com dados).
  const latestWeek = cidade.data?.series[cidade.data.series.length - 1];
  const refWeek =
    asOfParam ??
    (dashboard.data
      ? weekLabel(dashboard.data.as_of)
      : dashboard.error && latestWeek
        ? weekLabel(latestWeek)
        : undefined);
  const histParams = { asOf: refWeek };
  const casos = useCasos(refWeek ? neighborhoodId : null, histParams);
  const ovitrampas = useOvitrampas(refWeek ? neighborhoodId : null, histParams);
  const previsao = usePrevisao(neighborhoodId, { inputType, lag, nWeeks, asOf: asOfParam });

  const neighborhood = sortedBairros.find((n) => n.id === neighborhoodId);

  // Semanas disponíveis para replay, mais recentes primeiro, agrupadas por ano.
  const weeksByYear = useMemo(() => {
    const groups = new Map<number, string[]>();
    for (const w of [...(cidade.data?.series ?? [])].reverse()) {
      const list = groups.get(w.epi_year) ?? [];
      list.push(weekLabel(w));
      groups.set(w.epi_year, list);
    }
    return [...groups.entries()];
  }, [cidade.data]);

  // ── Séries para os gráficos ───────────────────────────────────────────────
  const last52 = useMemo(() => (casos.data?.series ?? []).slice(-52), [casos.data]);
  const casesSeries = useMemo(() => last52.map((p) => ({ label: shortWeek(p), casos: p.cases })), [last52]);
  const thisWeek = last52[last52.length - 1];
  const total52 = last52.reduce((s, p) => s + p.cases, 0);

  const oviSeries = useMemo(
    () =>
      (ovitrampas.data?.series ?? []).slice(-24).map((p) => ({
        label: shortWeek(p),
        opi: p.opi == null ? null : +p.opi.toFixed(2),
        edi: p.edi == null ? null : +p.edi.toFixed(1),
      })),
    [ovitrampas.data]
  );
  const lastOvi = ovitrampas.data?.series[ovitrampas.data.series.length - 1];

  // Últimas 8 semanas observadas + semanas previstas, no mesmo eixo.
  const forecastChart = useMemo(() => {
    const observed = last52.slice(-8).map((p) => ({ label: shortWeek(p), observado: p.cases }));
    const predicted = (previsao.data?.series ?? []).map((p) => ({
      label: shortWeek(p),
      previsto: +p.predicted_cases.toFixed(1),
      dispersao:
        p.lower_bound != null && p.upper_bound != null
          ? [+p.lower_bound.toFixed(1), +p.upper_bound.toFixed(1)]
          : undefined,
      observado: p.actual_cases ?? undefined,
    }));
    if (observed.length && predicted.length) {
      // liga a linha prevista ao último ponto observado
      const lastObs = observed[observed.length - 1];
      Object.assign(lastObs, { previsto: lastObs.observado });
    }
    return [...observed, ...predicted];
  }, [last52, previsao.data]);

  const nextWeek = previsao.data?.series[0];
  const thresholds = previsao.data?.risk_thresholds;

  if (!authed) return null;

  return (
    <div className="bg-[#DFE9FF] min-h-screen w-full p-7">
      <TopNav active="dashboard" />

      {/* FILTROS */}
      <div className="w-full bg-white px-10 py-4 flex flex-wrap items-end gap-4 border-t border-gray-100">
        <Field label="Bairro">
          <select
            id="neighborhood-select"
            value={neighborhoodId ?? ""}
            onChange={(e) => setNeighborhoodId(Number(e.target.value))}
            className={selectClass}
            disabled={!sortedBairros.length}
          >
            {sortedBairros.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
                {n.district_name ? ` (${n.district_name})` : ""}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Semana de referência">
          <select id="as-of-select" value={asOf} onChange={(e) => setAsOf(e.target.value)} className={selectClass}>
            <option value="">Mais recente{dashboard.data && !asOf ? ` (${weekLabel(dashboard.data.as_of)})` : ""}</option>
            {weeksByYear.map(([year, labels]) => (
              <optgroup key={year} label={String(year)}>
                {labels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>

        <Field label="Preditor">
          <select
            id="input-type-select"
            value={inputType}
            onChange={(e) => setInputType(e.target.value as InputType)}
            className={selectClass}
          >
            {(Object.keys(INPUT_LABEL) as InputType[]).map((t) => (
              <option key={t} value={t}>
                {INPUT_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Janela de entrada (lag)">
          <select
            id="lag-select"
            value={lag}
            onChange={(e) => setLag(Number(e.target.value) as Lag)}
            className={selectClass}
          >
            {LAGS.map((l) => (
              <option key={l} value={l}>
                {lagText(l)}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Semanas à frente">
          <select
            id="n-weeks-select"
            value={nWeeks}
            onChange={(e) => setNWeeks(Number(e.target.value))}
            className={selectClass}
          >
            {Array.from({ length: maxHorizon }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>

        <div className="ml-auto flex items-center gap-3">
          {previsao.data && <RiskBadge level={previsao.data.risk_level} source={previsao.data.risk_source} />}
          <span className="text-xs text-gray-400">
            {neighborhood?.name ?? "—"} · {refWeek ?? "…"}
          </span>
        </div>
      </div>

      {(bairros.error || cidade.error) && (
        <div className="bg-white px-10 pb-3">
          <ErrorBadge msg={(bairros.error ?? cidade.error)!} />
        </div>
      )}

      {/* CONTEÚDO */}
      <div className="w-full rounded-b-3xl p-6 grid grid-cols-3 gap-6 mt-[-2px] bg-[#EAF1FF]">
        {/* COLUNA ESQUERDA */}
        <div className="col-span-1 flex flex-col gap-6">
          <div className="bg-[#F6FAFF] rounded-2xl p-5 shadow">
            <h2 className="font-semibold text-gray-700 mb-4">Resumo — {neighborhood?.name ?? "…"}</h2>
            <div className="grid grid-cols-1 gap-3">
              <div className="bg-white rounded-xl p-4 shadow-sm">
                <p className="text-sm text-gray-500">Casos na semana de referência</p>
                <h3 className="text-3xl font-bold text-blue-600">
                  {casos.loading ? "…" : thisWeek ? thisWeek.cases : "—"}
                </h3>
                <p className="text-xs text-gray-400">
                  {thisWeek ? weekLabel(thisWeek) : ""} · {total52} nas últimas {last52.length} semanas
                </p>
              </div>

              <div className="bg-white rounded-xl p-4 shadow-sm">
                <p className="text-sm text-gray-500">Previsão próxima semana</p>
                <h3 className="text-3xl font-bold text-purple-600">
                  {previsao.loading ? "…" : nextWeek ? nextWeek.predicted_cases.toFixed(1) : "N/D"}
                </h3>
                <p className="text-xs text-gray-400">
                  casos previstos (LSTM{previsao.data?.risk_source === "observed" ? ", experimental" : ""}) ·
                  estimativa por fração da cidade
                </p>
              </div>

              {previsao.data && (
                <div
                  className="rounded-xl p-4 shadow-sm text-white"
                  style={{
                    background: `linear-gradient(135deg, ${riskColor(previsao.data.risk_level)}cc, ${riskColor(
                      previsao.data.risk_level
                    )})`,
                  }}
                >
                  <p className="text-sm opacity-80">
                    Nível de risco ({previsao.data.risk_source === "forecast" ? "pela previsão" : "pelos casos observados"})
                  </p>
                  <h3 className="text-2xl font-bold">{riskLabel(previsao.data.risk_level)}</h3>
                  {thresholds && (
                    <p className="text-xs opacity-80 mt-1">
                      Moderado acima de {thresholds.moderate_from} casos/semana (p{thresholds.percentiles[0]}); alto
                      acima de {thresholds.high_from} (p{thresholds.percentiles[1]}) · {thresholds.history_weeks}{" "}
                      semanas de histórico
                    </p>
                  )}
                  <p className="text-xs opacity-70 mt-1">
                    Modelo {previsao.data.model_version} · {INPUT_LABEL[previsao.data.input_type]} · lag{" "}
                    {previsao.data.lag}
                  </p>
                </div>
              )}
            </div>
            {casos.error && <ErrorBadge msg={casos.error} />}
          </div>

          {/* OVITRAMPAS */}
          <div className="bg-[#F6FAFF] rounded-2xl p-5 shadow">
            <h2 className="font-semibold text-gray-700 mb-3">Ovitrampas (IOP/IDE)</h2>
            {ovitrampas.loading ? (
              <Spinner />
            ) : ovitrampas.error ? (
              <ErrorBadge msg={ovitrampas.error} />
            ) : (
              <>
                {lastOvi && (
                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <div className="bg-white rounded-xl p-3 text-center shadow-sm">
                      <p className="text-xs text-gray-500">IOP ({weekLabel(lastOvi)})</p>
                      <p className="text-xl font-bold text-teal-600">{lastOvi.opi?.toFixed(2) ?? "—"}</p>
                      <p className="text-xs text-gray-400">0–1</p>
                    </div>
                    <div className="bg-white rounded-xl p-3 text-center shadow-sm">
                      <p className="text-xs text-gray-500">IDE ({weekLabel(lastOvi)})</p>
                      <p className="text-xl font-bold text-orange-500">{lastOvi.edi?.toFixed(1) ?? "—"}</p>
                      <p className="text-xs text-gray-400">ovos/armadilha</p>
                    </div>
                  </div>
                )}
                <div className="h-[140px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={oviSeries}>
                      <XAxis dataKey="label" tick={{ fontSize: 9 }} interval={5} />
                      <YAxis yAxisId="opi" tick={{ fontSize: 9 }} domain={[0, 1]} />
                      <YAxis yAxisId="edi" orientation="right" tick={{ fontSize: 9 }} />
                      <Tooltip />
                      <Line yAxisId="opi" type="monotone" dataKey="opi" stroke="#14B8A6" strokeWidth={2} dot={false} name="IOP" connectNulls />
                      <Line yAxisId="edi" type="monotone" dataKey="edi" stroke="#F97316" strokeWidth={2} dot={false} name="IDE" connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </div>

          {/* ALERTAS */}
          <div className="bg-[#F6FAFF] rounded-2xl p-5 shadow">
            <h2 className="font-semibold text-gray-700 mb-3">
              Bairros em alerta
              {dashboard.data && <span className="text-gray-400 font-normal"> · {dashboard.data.neighborhoods_on_alert}</span>}
            </h2>
            {dashboard.loading ? (
              <Spinner />
            ) : dashboard.error ? (
              <ErrorBadge msg={dashboard.error} />
            ) : dashboard.data?.alerts.length ? (
              <ul className="space-y-2 max-h-[220px] overflow-y-auto">
                {dashboard.data.alerts.map((a) => (
                  <li key={a.neighborhood_id}>
                    <button
                      type="button"
                      onClick={() => setNeighborhoodId(a.neighborhood_id)}
                      className="w-full text-left bg-white rounded-lg px-3 py-2 shadow-sm flex items-center justify-between hover:bg-blue-50"
                    >
                      <span className="text-sm text-gray-700">{a.name}</span>
                      <span className="text-xs font-semibold" style={{ color: riskColor(a.risk_level) }}>
                        {riskLabel(a.risk_level)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-400">Nenhum bairro em risco moderado ou alto.</p>
            )}
            {dashboard.data && (
              <p className="text-xs text-gray-400 mt-2">
                Risco calculado {dashboard.data.risk_source === "forecast" ? "pela previsão" : "pelos casos observados"} em{" "}
                {weekLabel(dashboard.data.as_of)}.
              </p>
            )}
          </div>
        </div>

        {/* COLUNA CENTRAL */}
        <div className="col-span-2 flex flex-col gap-6">
          <div className="bg-[#F0F4FF] rounded-2xl h-[320px] shadow p-3">
            <DashboardMap
              bubbles={dashboard.data?.map}
              selectedId={neighborhoodId ?? undefined}
              loading={dashboard.loading}
              riskSource={dashboard.data?.risk_source}
              onSelect={setNeighborhoodId}
            />
          </div>

          {/* CASOS */}
          <div className="bg-[#F8FAFF] rounded-2xl p-6 shadow">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-gray-700 font-semibold">Casos notificados — {neighborhood?.name ?? "…"}</h2>
              <span className="text-xs text-gray-400">últimas 52 semanas epidemiológicas até {refWeek ?? "…"}</span>
            </div>
            {casos.loading ? (
              <Spinner />
            ) : casos.error ? (
              <ErrorBadge msg={casos.error} />
            ) : (
              <div className="w-full h-[200px] mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={casesSeries}>
                    <defs>
                      <linearGradient id="casesGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4A6DFF" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#4A6DFF" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={Math.max(0, Math.floor(casesSeries.length / 8))} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="casos" stroke="#4A6DFF" strokeWidth={2.5} fill="url(#casesGrad)" dot={false} name="Casos" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* PREVISÃO */}
          <div className="bg-[#F8FAFF] rounded-2xl p-6 shadow space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-gray-700 font-semibold">
                Previsão — próximas {nWeeks} semana{nWeeks > 1 ? "s" : ""}
              </h2>
              {previsao.data && (
                <span className="text-xs text-gray-400">
                  a partir de {weekLabel(previsao.data.as_of)} · gerada em{" "}
                  {new Date(previsao.data.generated_at).toLocaleDateString("pt-BR")}
                </span>
              )}
            </div>
            <ForecastNotice riskSource={previsao.data?.risk_source} inSample={previsao.data?.in_sample} />
            {previsao.loading ? (
              <Spinner />
            ) : previsao.error ? (
              <ErrorBadge msg={previsao.error} />
            ) : (
              <>
                <div className="w-full h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={forecastChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Area
                        type="monotone"
                        dataKey="dispersao"
                        stroke="none"
                        fill="#A855F7"
                        fillOpacity={0.15}
                        name="Dispersão entre repetições (±1 DP)"
                      />
                      <Line type="monotone" dataKey="observado" stroke="#4A6DFF" strokeWidth={2} dot={{ r: 3 }} name="Observado" />
                      <Line
                        type="monotone"
                        dataKey="previsto"
                        stroke="#A855F7"
                        strokeWidth={2.5}
                        strokeDasharray="6 3"
                        dot={{ r: 4, fill: "#A855F7" }}
                        name="Previsto"
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-xs text-gray-400">
                  A faixa mostra o quanto as repetições do modelo discordam; não é um intervalo de confiança. A previsão
                  do bairro é a da cidade multiplicada pela fração habitual de casos do bairro.
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Page;
