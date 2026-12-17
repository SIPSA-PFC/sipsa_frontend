"use client";
import React, { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { shortWeek, type AreaWeekCasesOut, type ForecastOut } from "../lib/api";

/**
 * Últimas semanas observadas até a semana de referência + semanas previstas,
 * no mesmo eixo, com a dispersão entre repetições do modelo.
 */
export default function ForecastChart({
  forecast,
  history,
  contextWeeks = 8,
  height = 220,
}: {
  forecast: ForecastOut;
  /** Histórico da mesma área; só as semanas até `forecast.as_of` são usadas. */
  history: AreaWeekCasesOut[];
  contextWeeks?: number;
  height?: number;
}) {
  const data = useMemo(() => {
    const asOf = forecast.as_of.week_start;
    const observed = history
      .filter((p) => p.week_start <= asOf)
      .slice(-contextWeeks)
      .map((p) => ({ label: shortWeek(p), observado: p.cases as number | undefined, previsto: undefined as number | undefined }));
    const predicted = forecast.series.map((p) => ({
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
      const last = observed[observed.length - 1];
      last.previsto = last.observado;
    }
    return [...observed, ...predicted];
  }, [forecast, history, contextWeeks]);

  return (
    <>
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 10 }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} />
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
        A faixa mostra o quanto as repetições do modelo discordam; não é um intervalo de confiança.
        {forecast.method === "split" &&
          " Para bairro ou distrito, a previsão é a da cidade multiplicada pela fração habitual de casos da área."}
      </p>
    </>
  );
}
