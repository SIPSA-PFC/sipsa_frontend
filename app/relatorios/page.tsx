"use client";
import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import ForecastChart from "../components/ForecastChart";
import SeasonalityHeatmap, { levelFor, seriesThresholds } from "../components/SeasonalityHeatmap";
import { ErrorBadge, Field, ForecastNotice, RiskBadge, selectClass, Spinner, TopNav } from "../components/ui";
import {
  useAreaCasos,
  useAreaOvitrampas,
  useAreaPrevisao,
  useBairros,
  useCidadeCasos,
  useDashboard,
  useDistritos,
  useRequireAuth,
  useResultados,
} from "../lib/hooks";
import {
  RISK_COLOR,
  RISK_LABEL,
  weekLabel,
  type Area,
  type AreaOvitrapOut,
  type AreaWeekCasesOut,
  type ModelMetricsOut,
  type RiskLevel,
} from "../lib/api";

// Configuração padrão do backend: IDE, lag 6, até 4 semanas à frente.
const FORECAST = { inputType: "edi", lag: 6, nWeeks: 4 } as const;

type Scope = Area["scope"];
const SCOPE_LABEL: Record<Scope, string> = { cidade: "Cidade", distrito: "Distrito sanitário", bairro: "Bairro" };

const sWeek = (w: number) => `S${String(w).padStart(2, "0")}`;
const fmt = (n: number, digits = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: digits, minimumFractionDigits: digits });

/** "6:4 past samples" → "semanas i−6 a i−4"; "1 past sample" → "semana i−1". */
function lagText(label: string): string {
  const m = label.match(/^(\d+)(?::(\d+))?/);
  if (!m) return label;
  return m[2] ? `i−${m[1]} a i−${m[2]}` : `i−${m[1]}`;
}

const isSystemConfig = (m: ModelMetricsOut) => m.input_type === "edi" && m.lag_label.startsWith(`${FORECAST.lag}:`);

/** CSV semanal do ano (separador ";" e vírgula decimal, como o Excel em pt-BR espera). */
function downloadCsv(filename: string, cases: AreaWeekCasesOut[], ovi: AreaOvitrapOut | null) {
  const oviByWeek = new Map((ovi?.series ?? []).map((p) => [p.week_start, p]));
  const num = (v: number | null | undefined, d: number) => (v == null ? "" : v.toFixed(d).replace(".", ","));
  const rows = [
    ["semana_epidemiologica", "inicio_semana", "casos", "incidencia_100k", "iop", "ide"],
    ...cases.map((p) => {
      const o = oviByWeek.get(p.week_start);
      return [weekLabel(p), p.week_start, String(p.cases), num(p.incidence_per_100k, 2), num(o?.opi, 3), num(o?.edi, 2)];
    }),
  ];
  const blob = new Blob(["\uFEFF" + rows.map((r) => r.join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-white text-gray-700 rounded-2xl p-6 shadow break-inside-avoid ${className}`}>{children}</div>
);

function Kpi({ title, value, hint, color }: { title: string; value: React.ReactNode; hint?: React.ReactNode; color: string }) {
  return (
    <div className="bg-white rounded-2xl p-5 shadow text-center break-inside-avoid">
      <p className="text-sm text-gray-500">{title}</p>
      <h2 className={`text-3xl xl:text-4xl font-bold mt-1 ${color}`}>{value}</h2>
      {hint && <p className="text-xs text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

const Page = () => {
  const authed = useRequireAuth();

  const [scope, setScope] = useState<Scope>("cidade");
  const [chosenDistrict, setDistrictId] = useState<number | null>(null);
  const [chosenNeighborhood, setNeighborhoodId] = useState<number | null>(null);
  const [chosenYear, setSelectedYear] = useState<number | null>(null);
  const [chosenWeek, setWeek] = useState(""); // "" = fim do ano (no último ano, a semana mais recente)

  const bairros = useBairros(authed);
  const distritos = useDistritos(authed);
  const cidade = useCidadeCasos({}, authed);
  const resultados = useResultados(authed);

  const sortedBairros = useMemo(
    () => [...(bairros.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [bairros.data]
  );
  const sortedDistritos = useMemo(
    () => [...(distritos.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [distritos.data]
  );
  const neighborhoodId = chosenNeighborhood ?? sortedBairros[0]?.id ?? null;
  const districtId = chosenDistrict ?? sortedDistritos[0]?.id ?? null;

  const area = useMemo<Area | null>(() => {
    if (!authed) return null;
    if (scope === "cidade") return { scope };
    if (scope === "distrito") return districtId === null ? null : { scope, id: districtId };
    return neighborhoodId === null ? null : { scope, id: neighborhoodId };
  }, [authed, scope, districtId, neighborhoodId]);

  const years = useMemo(
    () => [...new Set((cidade.data?.series ?? []).map((p) => p.epi_year))].sort(),
    [cidade.data]
  );
  const lastYear = years[years.length - 1];
  const selectedYear = chosenYear ?? lastYear ?? null;

  // Histórico completo da área (heatmap, comparação com o ano anterior); o ano é filtrado daqui.
  const casos = useAreaCasos(area);
  const history = useMemo(() => casos.data?.series ?? [], [casos.data]);
  const yearSeries = useMemo(() => history.filter((p) => p.epi_year === selectedYear), [history, selectedYear]);
  const ovitrampas = useAreaOvitrampas(selectedYear === null ? null : area, {
    yearFrom: selectedYear ?? undefined,
    yearTo: selectedYear ?? undefined,
  });

  // Semana de referência (replay): previsão e risco como o sistema os teria mostrado naquela semana.
  // Sem escolha: última semana do ano; no último ano, a semana completa mais recente (padrão do backend).
  const isLastYear = selectedYear === lastYear;
  const yearEnd = yearSeries[yearSeries.length - 1];
  const yearWeeks = useMemo(
    () =>
      (cidade.data?.series ?? [])
        .filter((p) => p.epi_year === selectedYear)
        .map((p) => weekLabel(p))
        .reverse(),
    [cidade.data, selectedYear]
  );
  const weekInYear = yearWeeks.includes(chosenWeek) ? chosenWeek : ""; // trocar o ano volta ao padrão
  const asOf = weekInYear || (isLastYear || !yearEnd ? undefined : weekLabel(yearEnd));
  const ready = selectedYear !== null && (isLastYear || yearEnd !== undefined);
  const previsao = useAreaPrevisao(ready ? area : null, { ...FORECAST, asOf });
  const dashboard = useDashboard({ inputType: FORECAST.inputType, lag: FORECAST.lag, asOf }, authed && ready);

  const areaName =
    casos.data?.area_name ??
    (scope === "cidade"
      ? "Natal"
      : scope === "distrito"
        ? sortedDistritos.find((d) => d.id === districtId)?.name
        : sortedBairros.find((n) => n.id === neighborhoodId)?.name) ??
    "—";

  // ── Indicadores do ano ──────────────────────────────────────────────────
  const thresholds = useMemo(() => seriesThresholds(history), [history]);
  const kpis = useMemo(() => {
    const total = yearSeries.reduce((s, p) => s + p.cases, 0);
    const lastWeek = yearSeries[yearSeries.length - 1]?.epi_week ?? 0;
    // Mesmo trecho do ano anterior, para comparar anos incompletos de forma justa.
    const prev = history.filter((p) => p.epi_year === (selectedYear ?? 0) - 1 && p.epi_week <= lastWeek);
    const prevTotal = prev.length ? prev.reduce((s, p) => s + p.cases, 0) : null;
    const withIncidence = yearSeries.filter((p) => p.incidence_per_100k != null);
    const incidence = withIncidence.length ? withIncidence.reduce((s, p) => s + p.incidence_per_100k!, 0) : null;
    const peak = yearSeries.reduce<AreaWeekCasesOut | null>((b, p) => (b === null || p.cases > b.cases ? p : b), null);
    const highWeeks = yearSeries.filter((p) => levelFor(p.cases, thresholds) === "high").length;
    return { total, lastWeek, prevTotal, incidence, peak, highWeeks };
  }, [yearSeries, history, selectedYear, thresholds]);
  const partial = isLastYear && kpis.lastWeek > 0 && kpis.lastWeek < 52;
  const delta = kpis.prevTotal ? ((kpis.total - kpis.prevTotal) / kpis.prevTotal) * 100 : null;

  // ── Séries dos gráficos ─────────────────────────────────────────────────
  const casosSeries = useMemo(
    () => yearSeries.map((p) => ({ semana: sWeek(p.epi_week), casos: p.cases, nivel: levelFor(p.cases, thresholds) })),
    [yearSeries, thresholds]
  );
  const oviSeries = useMemo(
    () =>
      (ovitrampas.data?.series ?? []).map((p) => ({
        semana: sWeek(p.epi_week),
        opi: p.opi == null ? null : +p.opi.toFixed(2),
        edi: p.edi == null ? null : +p.edi.toFixed(1),
      })),
    [ovitrampas.data]
  );

  // ── Panorama: bairros por nível de risco na semana de referência ────────
  const districtNeighborhoods = useMemo(
    () => (scope === "distrito" ? new Set(sortedDistritos.find((d) => d.id === districtId)?.neighborhood_ids) : null),
    [scope, sortedDistritos, districtId]
  );
  const panorama = useMemo(() => {
    const bubbles = (dashboard.data?.map ?? []).filter(
      (b) => districtNeighborhoods === null || districtNeighborhoods.has(b.neighborhood_id)
    );
    const counts: Record<RiskLevel, number> = { high: 0, moderate: 0, low: 0 };
    for (const b of bubbles) counts[b.risk_level] += 1;
    const atRisk = bubbles
      .filter((b) => b.risk_level !== "low")
      .sort((a, b) => (a.risk_level === b.risk_level ? b.total_cases_this_week - a.total_cases_this_week : a.risk_level === "high" ? -1 : 1));
    return { counts, total: bubbles.length, atRisk };
  }, [dashboard.data, districtNeighborhoods]);

  const ediBest = resultados.data?.best_models?.find((m) => m.input_type === "edi");
  const ediBestSeries = useMemo(
    () =>
      (ediBest?.series ?? []).map((p) => ({
        semana: new Date(p.week_start + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        observado: +p.actual.toFixed(2),
        previsto: +p.predicted_mean.toFixed(2),
      })),
    [ediBest]
  );

  const selectNeighborhood = (id: number) => {
    setScope("bairro");
    setNeighborhoodId(id);
  };

  // Semana de referência marcada no gráfico de barras (mesmo rótulo do eixo).
  const refBar =
    previsao.data && previsao.data.as_of.epi_year === selectedYear ? sWeek(previsao.data.as_of.epi_week) : null;

  if (!authed) return null;

  const loadingYear = casos.loading && !casos.data;
  const fileName = `sipsa_${areaName.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-")}_${selectedYear}.csv`;

  return (
    <div className="bg-[#DFE9FF] min-h-screen w-full p-4 md:p-7 print:bg-white print:p-0">
      <div className="print:hidden">
        <TopNav active="relatorios" />
      </div>

      {/* Cabeçalho só na impressão (os filtros não são impressos). */}
      <div className="hidden print:block mb-4">
        <h1 className="text-2xl font-bold text-gray-900">
          SIPSA — Relatório de dengue: {areaName}, {selectedYear}
        </h1>
        <p className="text-sm text-gray-500">
          {SCOPE_LABEL[scope]}
          {previsao.data ? ` · semana de referência ${weekLabel(previsao.data.as_of)}` : ""} · emitido em {new Date().toLocaleDateString("pt-BR")}
        </p>
      </div>

      {/* FILTROS */}
      <div className="w-full bg-white px-6 md:px-10 py-4 flex flex-wrap items-end gap-4 border-t border-gray-100 print:hidden">
        <Field label="Abrangência" htmlFor="relatorio-scope-select">
          <select
            id="relatorio-scope-select"
            value={scope}
            onChange={(e) => setScope(e.target.value as Scope)}
            className={selectClass}
          >
            {(Object.keys(SCOPE_LABEL) as Scope[]).map((s) => (
              <option key={s} value={s}>
                {SCOPE_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        {scope === "distrito" && (
          <Field label="Distrito" htmlFor="relatorio-district-select">
            <select
              id="relatorio-district-select"
              value={districtId ?? ""}
              onChange={(e) => setDistrictId(Number(e.target.value))}
              className={selectClass}
            >
              {sortedDistritos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {scope === "bairro" && (
          <Field label="Bairro" htmlFor="relatorio-neighborhood-select">
            <select
              id="relatorio-neighborhood-select"
              value={neighborhoodId ?? ""}
              onChange={(e) => setNeighborhoodId(Number(e.target.value))}
              className={selectClass}
            >
              {sortedBairros.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                  {n.district_name ? ` (${n.district_name})` : ""}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Ano epidemiológico" htmlFor="relatorio-year-select">
          <select
            id="relatorio-year-select"
            value={selectedYear ?? ""}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className={selectClass}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Semana de referência" htmlFor="relatorio-week-select">
          <select
            id="relatorio-week-select"
            value={weekInYear}
            onChange={(e) => setWeek(e.target.value)}
            className={selectClass}
          >
            <option value="">
              {isLastYear ? "Mais recente" : `Fim do ano${yearEnd ? ` (${weekLabel(yearEnd)})` : ""}`}
            </option>
            {yearWeeks.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </Field>
        <div className="ml-auto flex items-center gap-3">
          {previsao.data && <RiskBadge level={previsao.data.risk_level} source={previsao.data.risk_source} />}
          <button
            type="button"
            disabled={!yearSeries.length}
            onClick={() => downloadCsv(fileName, yearSeries, ovitrampas.data)}
            className="text-sm px-3 py-2 rounded-lg bg-[#F3F6FF] text-blue-700 hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
          >
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="text-sm px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
          >
            Imprimir / PDF
          </button>
        </div>
      </div>
      {(bairros.error || distritos.error || cidade.error) && (
        <div className="bg-white px-10 pb-3">
          <ErrorBadge msg={(bairros.error ?? distritos.error ?? cidade.error)!} />
        </div>
      )}

      {/* CONTEÚDO */}
      <div className="w-full rounded-b-3xl p-4 md:p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 mt-[-2px] bg-[#EAF1FF] print:bg-white print:block print:space-y-4">
        <div className="lg:col-span-2 flex flex-col gap-6">
          {/* KPIs */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi
              title="Total de casos"
              color="text-blue-600"
              value={loadingYear ? "…" : fmt(kpis.total)}
              hint={
                delta === null ? (
                  partial ? `parcial: até ${sWeek(kpis.lastWeek)}` : "sem ano anterior para comparar"
                ) : (
                  <>
                    <span className={delta > 0 ? "text-red-500" : "text-green-600"}>
                      {delta > 0 ? "+" : ""}
                      {fmt(delta)}%
                    </span>{" "}
                    vs {(selectedYear ?? 0) - 1}
                    {partial ? ` (até ${sWeek(kpis.lastWeek)})` : ""}
                  </>
                )
              }
            />
            <Kpi
              title="Semana de pico"
              color="text-red-500"
              value={loadingYear ? "…" : kpis.peak && kpis.peak.cases > 0 ? sWeek(kpis.peak.epi_week) : "—"}
              hint={kpis.peak && kpis.peak.cases > 0 ? `${fmt(kpis.peak.cases)} casos` : "sem casos no ano"}
            />
            <Kpi
              title="Incidência no ano"
              color="text-purple-600"
              value={loadingYear ? "…" : kpis.incidence === null ? "—" : fmt(kpis.incidence)}
              hint={kpis.incidence === null ? "população não disponível" : "casos por 100 mil hab. (Censo 2010)"}
            />
            <Kpi
              title="Semanas em risco alto"
              color="text-orange-500"
              value={loadingYear ? "…" : kpis.highWeeks}
              hint={`acima do p90 do histórico (${fmt(thresholds.high, 1)} casos)`}
            />
          </div>
          {casos.error && <ErrorBadge msg={casos.error} />}

          {/* CASOS POR SEMANA */}
          <Card>
            <h2 className="font-semibold text-lg text-gray-800 mb-1">
              Casos notificados por semana — {areaName} ({selectedYear ?? "…"})
            </h2>
            <p className="text-xs text-gray-400 mb-4">
              Cor de cada barra pela regra de risco aplicada ao histórico da área (p50 e p90), como no mapa de sazonalidade.
            </p>
            {loadingYear ? (
              <Spinner />
            ) : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={casosSeries} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="semana" tick={{ fontSize: 10 }} interval={3} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    {refBar && (
                      <ReferenceLine
                        x={refBar}
                        stroke="#1E3A8A"
                        strokeDasharray="4 3"
                        label={{ value: "referência", position: "top", fontSize: 10, fill: "#1E3A8A" }}
                      />
                    )}
                    <Bar dataKey="casos" radius={[4, 4, 0, 0]} name="Casos">
                      {casosSeries.map((p) => (
                        <Cell key={p.semana} fill={RISK_COLOR[p.nivel]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {/* PREVISÃO */}
          <Card className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-lg text-gray-800">
                Previsão — {FORECAST.nWeeks} semanas após {previsao.data ? weekLabel(previsao.data.as_of) : "…"}
              </h2>
              {previsao.data && (
                <p className="text-xs text-gray-400">
                  Modelo {previsao.data.model_version} · IDE · lag {previsao.data.lag}
                </p>
              )}
            </div>
            {asOf && (
              <p className="text-xs text-gray-500">
                Replay: o que o sistema teria previsto em {asOf}, só com os dados disponíveis naquela semana, ao lado
                do que aconteceu depois.
              </p>
            )}
            <ForecastNotice riskSource={previsao.data?.risk_source} inSample={previsao.data?.in_sample} />
            {previsao.loading ? (
              <Spinner />
            ) : previsao.error ? (
              <ErrorBadge msg={previsao.error} />
            ) : (
              previsao.data && <ForecastChart forecast={previsao.data} history={history} height={200} />
            )}
          </Card>

          {/* OVITRAMPAS */}
          <Card>
            <h2 className="font-semibold text-lg text-gray-800 mb-4">
              Ovitrampas — IOP e IDE ({areaName}, {selectedYear ?? "…"})
            </h2>
            {ovitrampas.loading ? (
              <Spinner />
            ) : ovitrampas.error ? (
              <ErrorBadge msg={ovitrampas.error} />
            ) : oviSeries.length === 0 ? (
              <p className="text-sm text-gray-400">Sem leituras de ovitrampa no período.</p>
            ) : (
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={oviSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="semana" tick={{ fontSize: 10 }} interval={3} />
                    <YAxis yAxisId="opi" tick={{ fontSize: 10 }} domain={[0, 1]} label={{ value: "IOP", angle: -90, position: "insideLeft", fontSize: 10 }} />
                    <YAxis yAxisId="edi" orientation="right" tick={{ fontSize: 10 }} label={{ value: "IDE", angle: 90, position: "insideRight", fontSize: 10 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line yAxisId="opi" type="monotone" dataKey="opi" stroke="#14B8A6" strokeWidth={2} dot={false} connectNulls name="IOP (Índice de Positividade de Ovitrampas)" />
                    <Line yAxisId="edi" type="monotone" dataKey="edi" stroke="#F97316" strokeWidth={2} dot={false} connectNulls name="IDE (Índice de Densidade de Ovos)" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>

        {/* COLUNA DIREITA */}
        <div className="lg:col-span-1 flex flex-col gap-6">
          {/* PANORAMA DE RISCOS */}
          <Card>
            <h2 className="font-semibold text-lg text-gray-800 mb-1">Panorama de riscos</h2>
            <p className="text-xs text-gray-400 mb-4">
              Bairros {scope === "distrito" ? `do distrito ${areaName} ` : "da cidade "}por nível de risco
              {dashboard.data ? ` em ${weekLabel(dashboard.data.as_of)}` : ""}
              {dashboard.data ? ` (${dashboard.data.risk_source === "forecast" ? "pela previsão" : "pelos casos observados"})` : ""}
            </p>
            {dashboard.loading ? (
              <Spinner />
            ) : dashboard.error ? (
              <ErrorBadge msg={dashboard.error} />
            ) : (
              <>
                <div className="space-y-4">
                  {(["high", "moderate", "low"] as RiskLevel[]).map((level) => (
                    <div key={level}>
                      <div className="flex justify-between text-sm">
                        <span>{RISK_LABEL[level]}</span>
                        <span className="font-semibold">
                          {panorama.counts[level]}{" "}
                          <span className="text-xs font-normal text-gray-400">de {panorama.total}</span>
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2 mt-1">
                        <div
                          className="h-2 rounded-full transition-all"
                          style={{
                            width: `${panorama.total ? (panorama.counts[level] / panorama.total) * 100 : 0}%`,
                            background: RISK_COLOR[level],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {panorama.atRisk.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs text-gray-500 mb-2">Bairros em risco alto ou moderado (clique para abrir):</p>
                    <div className="flex flex-wrap gap-2">
                      {panorama.atRisk.map((b) => (
                        <button
                          key={b.neighborhood_id}
                          type="button"
                          onClick={() => selectNeighborhood(b.neighborhood_id)}
                          title={`${b.total_cases_this_week} casos na semana`}
                          className="text-xs px-2 py-1 rounded-full border cursor-pointer hover:bg-gray-50"
                          style={{ borderColor: RISK_COLOR[b.risk_level], color: RISK_COLOR[b.risk_level] }}
                        >
                          {b.name} · {b.total_cases_this_week}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>

          {/* RESULTADOS DO ARTIGO */}
          <Card>
            <h2 className="font-semibold text-lg text-gray-800 mb-1">Desempenho do modelo no artigo</h2>
            <p className="text-xs text-gray-400 mb-4">
              Resultados publicados pelo artigo de referência (MATLAB), não do modelo em produção. r = correlação com o
              observado; RMSE em casos médios por bairro por semana. Janela: semanas anteriores usadas como entrada
              (i = semana prevista).
            </p>
            {resultados.loading ? (
              <Spinner />
            ) : resultados.error ? (
              <ErrorBadge msg={resultados.error} />
            ) : resultados.data ? (
              <>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-gray-400 text-left">
                      <th className="font-normal pb-1">Entrada</th>
                      <th className="font-normal pb-1">Janela</th>
                      <th className="font-normal pb-1 text-right">r</th>
                      <th className="font-normal pb-1 text-right">RMSE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultados.data.metrics.map((m) => {
                      const best = m.mean_r === resultados.data!.best_r || m.mean_rmse === resultados.data!.best_rmse;
                      return (
                        <tr
                          key={m.model_index}
                          className={`border-t border-gray-100 ${isSystemConfig(m) ? "bg-blue-50 font-semibold" : ""}`}
                          title={isSystemConfig(m) ? "Configuração usada pelo sistema" : undefined}
                        >
                          <td className="py-1">{m.input_type === "edi" ? "IDE" : "Dengue"}</td>
                          <td className="py-1">{lagText(m.lag_label)}</td>
                          <td className={`py-1 text-right ${m.mean_r === resultados.data!.best_r ? "text-blue-600" : ""}`}>
                            {m.mean_r.toFixed(3)}
                          </td>
                          <td className={`py-1 text-right ${m.mean_rmse === resultados.data!.best_rmse ? "text-blue-600" : ""}`}>
                            {m.mean_rmse.toFixed(2)}
                            {best ? " ★" : ""}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="text-xs text-gray-400 mt-2">
                  <span className="bg-blue-50 px-1 font-semibold">Destacada</span>: configuração usada pelo sistema
                  (IDE, {lagText(`${FORECAST.lag}:${FORECAST.lag - 2}`)}). ★ melhor r ou RMSE.
                </p>

                {ediBest && ediBestSeries.length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs text-gray-500 mb-2">
                      Melhor modelo com IDE no teste do artigo ({lagText(ediBest.lag_label)}, r {ediBest.mean_r.toFixed(2)})
                    </p>
                    <div className="h-[150px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={ediBestSeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                          <XAxis dataKey="semana" tick={{ fontSize: 9 }} interval={6} />
                          <YAxis tick={{ fontSize: 9 }} width={28} />
                          <Tooltip />
                          <Line type="monotone" dataKey="observado" stroke="#4A6DFF" strokeWidth={2} dot={false} name="Observado" />
                          <Line type="monotone" dataKey="previsto" stroke="#A855F7" strokeWidth={2} strokeDasharray="5 3" dot={false} name="Previsto" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

                <p className="text-xs text-gray-400 mt-3">
                  Teste: {resultados.data.test_period_start} a {resultados.data.test_period_end} ·{" "}
                  {resultados.data.n_reps} repetições. Repetir o valor da semana anterior já alcança r 0,93 nesse
                  período, por isso o sistema ainda trata a previsão como experimental.
                </p>
              </>
            ) : null}
          </Card>
        </div>

        {/* SAZONALIDADE */}
        <div className="lg:col-span-3 break-inside-avoid">
          {casos.data && <SeasonalityHeatmap series={history} areaName={areaName} highlightYear={selectedYear} />}
        </div>
      </div>
    </div>
  );
};

export default Page;
