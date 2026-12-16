"use client";
import React, { useMemo } from "react";
import { RISK_COLOR, type AreaWeekCasesOut } from "../lib/api";

/**
 * Sazonalidade real: uma linha por ano epidemiológico, uma célula por semana,
 * colorida com a mesma regra relativa do backend (percentis 50 e 90 do
 * histórico da área). Substitui o mock aleatório anterior.
 */
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

const DEFAULT_PERCENTILES: [number, number] = [50, 90]; // settings.risk_percentiles do backend

export default function SeasonalityHeatmap({
  series,
  areaName,
  percentiles = DEFAULT_PERCENTILES,
}: {
  series: AreaWeekCasesOut[];
  areaName: string;
  percentiles?: [number, number];
}) {
  const { years, byYear, moderate, high } = useMemo(() => {
    const sorted = series.map((p) => p.cases).sort((a, b) => a - b);
    const byYear = new Map<number, Map<number, number>>();
    for (const p of series) {
      if (!byYear.has(p.epi_year)) byYear.set(p.epi_year, new Map());
      byYear.get(p.epi_year)!.set(p.epi_week, p.cases);
    }
    return {
      years: [...byYear.keys()].sort(),
      byYear,
      moderate: percentile(sorted, percentiles[0]),
      high: percentile(sorted, percentiles[1]),
    };
  }, [series, percentiles]);

  const color = (v: number | undefined) =>
    v === undefined ? "#EEF2FE" : v > high ? RISK_COLOR.high : v > moderate ? RISK_COLOR.moderate : RISK_COLOR.low;

  const weeks = Array.from({ length: 53 }, (_, i) => i + 1);

  return (
    <div className="bg-white rounded-2xl px-8 py-6 shadow-md">
      <h2 className="text-gray-700 text-base mb-1">Sazonalidade — casos semanais em {areaName}</h2>
      <p className="text-xs text-gray-400 mb-4">
        Cada célula é uma semana epidemiológica. Cor pela mesma regra do nível de risco: acima do p{percentiles[1]} (
        {high.toFixed(1)} casos), acima do p{percentiles[0]} ({moderate.toFixed(1)}) ou abaixo, sobre todo o histórico
        exibido.
      </p>
      {years.length === 0 ? (
        <p className="text-sm text-gray-400">Sem dados.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="border-separate" style={{ borderSpacing: 2 }}>
            <thead>
              <tr>
                <th />
                {weeks.map((w) => (
                  <th key={w} className="text-[9px] font-normal text-gray-400 w-3">
                    {w % 4 === 1 ? w : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr key={y}>
                  <td className="text-xs text-gray-500 pr-2">{y}</td>
                  {weeks.map((w) => {
                    const v = byYear.get(y)?.get(w);
                    return (
                      <td key={w} title={v === undefined ? `${y}-${w}: sem dado` : `${y}-${w}: ${v} casos`}>
                        <div className="w-3 h-3 rounded-sm" style={{ background: color(v) }} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-end items-center gap-4 text-xs text-gray-500 mt-4">
        <span>
          <span className="inline-block w-3 h-3 rounded-sm mr-1 align-middle" style={{ background: RISK_COLOR.high }} />
          Alto
        </span>
        <span>
          <span className="inline-block w-3 h-3 rounded-sm mr-1 align-middle" style={{ background: RISK_COLOR.moderate }} />
          Moderado
        </span>
        <span>
          <span className="inline-block w-3 h-3 rounded-sm mr-1 align-middle" style={{ background: RISK_COLOR.low }} />
          Baixo
        </span>
      </div>
    </div>
  );
}
