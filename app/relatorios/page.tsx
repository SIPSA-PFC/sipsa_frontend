"use client";
import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import SeasonalityHeatmap from "../components/SeasonalityHeatmap";
import { ErrorBadge, Field, ForecastNotice, RiskBadge, selectClass, Spinner, TopNav } from "../components/ui";
import {
  useBairros,
  useCasos,
  useCidadeCasos,
  useDashboard,
  useOvitrampas,
  usePrevisao,
  useRequireAuth,
  useResultados,
} from "../lib/hooks";
import { RISK_COLOR, RISK_LABEL, weekLabel, type RiskLevel } from "../lib/api";

// Configuração padrão do backend: IDE, lag 6, até 4 semanas à frente.
const FORECAST = { inputType: "edi", lag: 6, nWeeks: 4 } as const;

const Page = () => {
  const authed = useRequireAuth();

  const [chosenNeighborhood, setNeighborhoodId] = useState<number | null>(null);
  const [chosenYear, setSelectedYear] = useState<number | null>(null);

  const bairros = useBairros(authed);
  const cidade = useCidadeCasos({}, authed);
  const resultados = useResultados(authed);

  const sortedBairros = useMemo(
    () => [...(bairros.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [bairros.data]
  );
  const neighborhoodId = chosenNeighborhood ?? sortedBairros[0]?.id ?? null;

  const years = useMemo(
    () => [...new Set((cidade.data?.series ?? []).map((p) => p.epi_year))].sort(),
    [cidade.data]
  );
  const lastYear = years[years.length - 1];
  const selectedYear = chosenYear ?? lastYear ?? null;

  // Histórico completo do bairro (heatmap); o ano selecionado é filtrado daqui, sem outra requisição.
  const casos = useCasos(neighborhoodId);
  const yearSeries = useMemo(
    () => (casos.data?.series ?? []).filter((p) => p.epi_year === selectedYear),
    [casos.data, selectedYear]
  );
  const ovitrampas = useOvitrampas(selectedYear === null ? null : neighborhoodId, {
    yearFrom: selectedYear ?? undefined,
    yearTo: selectedYear ?? undefined,
  });

  // Previsão e risco "como no fim do ano": última semana do ano selecionado.
  // No último ano, a semana completa mais recente (padrão do backend).
  const isLastYear = selectedYear === lastYear;
  const yearEnd = yearSeries[yearSeries.length - 1];
  const asOf = isLastYear || !yearEnd ? undefined : weekLabel(yearEnd);
  const ready = selectedYear !== null && (isLastYear || yearEnd !== undefined);
  const previsao = usePrevisao(ready ? neighborhoodId : null, { ...FORECAST, asOf });
  const dashboard = useDashboard({ inputType: FORECAST.inputType, lag: FORECAST.lag, asOf }, authed && ready);

  const neighborhoodName = sortedBairros.find((n) => n.id === neighborhoodId)?.name ?? "—";

  const casosSeries = useMemo(
    () => yearSeries.map((p) => ({ semana: `S${String(p.epi_week).padStart(2, "0")}`, casos: p.cases })),
    [yearSeries]
  );
  const oviSeries = useMemo(
    () =>
      (ovitrampas.data?.series ?? []).map((p) => ({
        semana: `S${String(p.epi_week).padStart(2, "0")}`,
        opi: p.opi == null ? null : +p.opi.toFixed(2),
        edi: p.edi == null ? null : +p.edi.toFixed(1),
      })),
    [ovitrampas.data]
  );
  const predSeries = useMemo(
    () =>
      (previsao.data?.series ?? []).map((p) => ({
        semana: weekLabel(p),
        previsao: +p.predicted_cases.toFixed(1),
        observado: p.actual_cases ?? undefined,
      })),
    [previsao.data]
  );

  const totalCases = yearSeries.reduce((s, p) => s + p.cases, 0);
  const incidence = yearSeries.reduce((s, p) => s + (p.incidence_per_100k ?? 0), 0);
  const peakWeek = yearSeries.reduce<(typeof yearSeries)[number] | null>(
    (best, p) => (best === null || p.cases > best.cases ? p : best),
    null
  );

  // Panorama: quantos bairros em cada nível de risco na semana de referência.
  const riskCounts = useMemo(() => {
    const counts: Record<RiskLevel, number> = { high: 0, moderate: 0, low: 0 };
    for (const b of dashboard.data?.map ?? []) counts[b.risk_level] += 1;
    return counts;
  }, [dashboard.data]);
  const nBubbles = dashboard.data?.map.length ?? 0;

  if (!authed) return null;

  return (
    <div className="bg-[#DFE9FF] min-h-screen w-full p-7">
      <TopNav active="relatorios" />

      {/* FILTROS */}
      <div className="w-full bg-white px-10 py-4 flex flex-wrap items-end gap-4 border-t border-gray-100">
        <Field label="Bairro">
          <select
            id="relatorio-neighborhood-select"
            value={neighborhoodId ?? ""}
            onChange={(e) => setNeighborhoodId(Number(e.target.value))}
            className={selectClass}
          >
            {sortedBairros.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ano epidemiológico">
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
        {previsao.data && (
          <div className="ml-auto">
            <RiskBadge level={previsao.data.risk_level} source={previsao.data.risk_source} />
          </div>
        )}
      </div>
      {(bairros.error || cidade.error) && (
        <div className="bg-white px-10 pb-3">
          <ErrorBadge msg={(bairros.error ?? cidade.error)!} />
        </div>
      )}

      {/* CONTEÚDO */}
      <div className="w-full rounded-b-3xl p-6 grid grid-cols-3 gap-6 mt-[-2px] bg-[#EAF1FF]">
        <div className="col-span-2 flex flex-col gap-6">
          {/* KPIs */}
          <div className="grid grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 shadow text-center">
              <p className="text-sm text-gray-500">Total de casos</p>
              <h2 className="text-4xl font-bold text-blue-600 mt-1">{casos.loading ? "…" : totalCases}</h2>
              <p className="text-xs text-gray-400 mt-1">
                {neighborhoodName} · {selectedYear ?? "…"}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 shadow text-center">
              <p className="text-sm text-gray-500">Semana de pico</p>
              <h2 className="text-4xl font-bold text-red-500 mt-1">
                {casos.loading ? "…" : peakWeek ? `S${String(peakWeek.epi_week).padStart(2, "0")}` : "—"}
              </h2>
              <p className="text-xs text-gray-400 mt-1">{peakWeek ? `${peakWeek.cases} casos` : "sem dados"}</p>
            </div>
            <div className="bg-white rounded-2xl p-5 shadow text-center">
              <p className="text-sm text-gray-500">Incidência no ano</p>
              <h2 className="text-4xl font-bold text-purple-600 mt-1">{casos.loading ? "…" : incidence.toFixed(0)}</h2>
              <p className="text-xs text-gray-400 mt-1">casos por 100 mil hab. (Censo 2010)</p>
            </div>
          </div>
          {casos.error && <ErrorBadge msg={casos.error} />}

          {/* CASOS POR SEMANA */}
          <div className="bg-white rounded-2xl p-6 shadow">
            <h2 className="font-semibold text-lg mb-4">
              Casos notificados por semana — {neighborhoodName} ({selectedYear ?? "…"})
            </h2>
            {casos.loading ? (
              <Spinner />
            ) : (
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={casosSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="semana" tick={{ fontSize: 10 }} interval={3} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="casos" fill="#4A6DFF" radius={[4, 4, 0, 0]} name="Casos" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* PREVISÃO */}
          <div className="bg-white rounded-2xl p-6 shadow space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-lg">
                Previsão — {FORECAST.nWeeks} semanas após {previsao.data ? weekLabel(previsao.data.as_of) : "…"}
              </h2>
              {previsao.data && (
                <p className="text-xs text-gray-400">
                  Modelo {previsao.data.model_version} · IDE · lag {previsao.data.lag}
                </p>
              )}
            </div>
            <ForecastNotice riskSource={previsao.data?.risk_source} inSample={previsao.data?.in_sample} />
            {previsao.loading ? (
              <Spinner />
            ) : previsao.error ? (
              <ErrorBadge msg={previsao.error} />
            ) : (
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={predSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="semana" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="previsao" stroke="#A855F7" strokeWidth={2.5} dot={{ r: 5, fill: "#A855F7" }} name="Previsto" />
                    <Line type="monotone" dataKey="observado" stroke="#4A6DFF" strokeWidth={2} dot={{ r: 4 }} name="Observado" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* OVITRAMPAS */}
          <div className="bg-white rounded-2xl p-6 shadow">
            <h2 className="font-semibold text-lg mb-4">
              Ovitrampas — IOP e IDE ({neighborhoodName}, {selectedYear ?? "…"})
            </h2>
            {ovitrampas.loading ? (
              <Spinner />
            ) : ovitrampas.error ? (
              <ErrorBadge msg={ovitrampas.error} />
            ) : (
              <div className="h-[200px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={oviSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="semana" tick={{ fontSize: 10 }} interval={3} />
                    <YAxis yAxisId="opi" tick={{ fontSize: 10 }} domain={[0, 1]} label={{ value: "IOP", angle: -90, position: "insideLeft", fontSize: 10 }} />
                    <YAxis yAxisId="edi" orientation="right" tick={{ fontSize: 10 }} label={{ value: "IDE", angle: 90, position: "insideRight", fontSize: 10 }} />
                    <Tooltip />
                    <Legend />
                    <Line yAxisId="opi" type="monotone" dataKey="opi" stroke="#14B8A6" strokeWidth={2} dot={false} connectNulls name="IOP (Índice de Positividade de Ovitrampas)" />
                    <Line yAxisId="edi" type="monotone" dataKey="edi" stroke="#F97316" strokeWidth={2} dot={false} connectNulls name="IDE (Índice de Densidade de Ovos)" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* COLUNA DIREITA */}
        <div className="col-span-1 flex flex-col gap-6">
          {/* PANORAMA DE RISCOS */}
          <div className="bg-white p-6 rounded-2xl shadow">
            <h2 className="font-semibold text-lg mb-1">Panorama de riscos</h2>
            <p className="text-xs text-gray-400 mb-4">
              Bairros por nível de risco{dashboard.data ? ` em ${weekLabel(dashboard.data.as_of)}` : ""}
              {dashboard.data ? ` (${dashboard.data.risk_source === "forecast" ? "pela previsão" : "pelos casos observados"})` : ""}
            </p>
            {dashboard.loading ? (
              <Spinner />
            ) : dashboard.error ? (
              <ErrorBadge msg={dashboard.error} />
            ) : (
              <div className="space-y-4">
                {(["high", "moderate", "low"] as RiskLevel[]).map((level) => (
                  <div key={level}>
                    <div className="flex justify-between text-sm">
                      <span>{RISK_LABEL[level]}</span>
                      <span className="font-semibold">
                        {riskCounts[level]} <span className="text-xs font-normal text-gray-400">de {nBubbles}</span>
                      </span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2 mt-1">
                      <div
                        className="h-2 rounded-full transition-all"
                        style={{
                          width: `${nBubbles ? (riskCounts[level] / nBubbles) * 100 : 0}%`,
                          background: RISK_COLOR[level],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* DESEMPENHO DO MODELO */}
          <div className="bg-white p-6 rounded-2xl shadow">
            <h2 className="font-semibold text-lg mb-1">Desempenho do modelo</h2>
            <p className="text-xs text-gray-400 mb-4">
              Resultados publicados no artigo (LSTM, média por bairro). r = correlação com o observado; RMSE em casos
              por bairro por semana.
            </p>
            {resultados.loading ? (
              <Spinner />
            ) : resultados.error ? (
              <ErrorBadge msg={resultados.error} />
            ) : resultados.data ? (
              <>
                <div className="grid grid-cols-2 gap-3 mb-4 text-center">
                  <div className="bg-[#F3F6FF] rounded-xl p-3">
                    <p className="text-xs text-gray-500">Melhor r</p>
                    <p className="text-2xl font-bold text-blue-600">{resultados.data.best_r.toFixed(3)}</p>
                  </div>
                  <div className="bg-[#F3F6FF] rounded-xl p-3">
                    <p className="text-xs text-gray-500">Menor RMSE</p>
                    <p className="text-2xl font-bold text-blue-600">{resultados.data.best_rmse.toFixed(2)}</p>
                  </div>
                </div>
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
                    {resultados.data.metrics.map((m) => (
                      <tr key={m.model_index} className="border-t border-gray-100">
                        <td className="py-1">{m.input_type === "edi" ? "IDE" : "Dengue"}</td>
                        <td className="py-1">{m.lag_label}</td>
                        <td className="py-1 text-right">{m.mean_r.toFixed(3)}</td>
                        <td className="py-1 text-right">{m.mean_rmse.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-gray-400 mt-3">
                  Teste: {resultados.data.test_period_start} a {resultados.data.test_period_end} ·{" "}
                  {resultados.data.n_reps} repetições. Um baseline ingênuo (repetir o valor observado) é competitivo; veja
                  docs/REPRODUCTION.md no backend.
                </p>
              </>
            ) : null}
          </div>
        </div>

        {/* SAZONALIDADE */}
        <div className="col-span-3">
          {casos.data && <SeasonalityHeatmap series={casos.data.series} areaName={neighborhoodName} />}
        </div>
      </div>
    </div>
  );
};

export default Page;
