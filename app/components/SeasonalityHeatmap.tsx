"use client";
import React, { useMemo } from "react";
import { RISK_COLOR, RISK_LABEL, type AreaWeekCasesOut, type RiskLevel } from "../lib/api";

/**
 * Sazonalidade real: uma linha por ano epidemiológico, uma célula por semana,
 * colorida com a mesma regra relativa do backend (percentis 50 e 90 do
 * histórico da área).
 */
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export const DEFAULT_PERCENTILES: [number, number] = [50, 90]; // settings.risk_percentiles do backend

/** Limites de risco moderado e alto sobre a série inteira (mesma regra do backend). */
export function seriesThresholds(
  series: AreaWeekCasesOut[],
  percentiles: [number, number] = DEFAULT_PERCENTILES
): { moderate: number; high: number } {
  const sorted = series.map((p) => p.cases).sort((a, b) => a - b);
  return { moderate: percentile(sorted, percentiles[0]), high: percentile(sorted, percentiles[1]) };
}

export function levelFor(cases: number, t: { moderate: number; high: number }): RiskLevel {
  return cases > t.high ? "high" : cases > t.moderate ? "moderate" : "low";
}

const EMPTY = "#E8EEFB";
const fmt1 = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

function Swatch({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block w-3 h-3 rounded-sm" style={{ background: color }} />
      {children}
    </span>
  );
}

export default function SeasonalityHeatmap({
  series,
  areaName,
  highlightYear,
  percentiles = DEFAULT_PERCENTILES,
}: {
  series: AreaWeekCasesOut[];
  areaName: string;
  highlightYear?: number | null;
  percentiles?: [number, number];
}) {
  const { years, byYear, nWeeks, thresholds } = useMemo(() => {
    const byYear = new Map<number, Map<number, number>>();
    let maxWeek = 52;
    for (const p of series) {
      if (!byYear.has(p.epi_year)) byYear.set(p.epi_year, new Map());
      byYear.get(p.epi_year)!.set(p.epi_week, p.cases);
      maxWeek = Math.max(maxWeek, p.epi_week);
    }
    return {
      years: [...byYear.keys()].sort(),
      byYear,
      nWeeks: maxWeek, // 53 só quando algum ano tem a semana 53
      thresholds: seriesThresholds(series, percentiles),
    };
  }, [series, percentiles]);

  const weeks = Array.from({ length: nWeeks }, (_, i) => i + 1);
  const grid = { gridTemplateColumns: `2.75rem repeat(${nWeeks}, minmax(0, 1fr))` };

  return (
    <div className="bg-white text-gray-700 rounded-2xl p-6 shadow">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 mb-5">
        <div>
          <h2 className="font-semibold text-lg text-gray-800">Sazonalidade — casos semanais em {areaName}</h2>
          <p className="text-xs text-gray-400 mt-1">
            Uma linha por ano, uma célula por semana epidemiológica. Cores pela regra do nível de risco sobre todo o
            histórico da área (p{percentiles[0]} e p{percentiles[1]}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600">
          <Swatch color={RISK_COLOR.high}>
            {RISK_LABEL.high} (&gt; {fmt1(thresholds.high)})
          </Swatch>
          <Swatch color={RISK_COLOR.moderate}>
            {RISK_LABEL.moderate} (&gt; {fmt1(thresholds.moderate)})
          </Swatch>
          <Swatch color={RISK_COLOR.low}>{RISK_LABEL.low}</Swatch>
          <Swatch color={EMPTY}>Sem dado</Swatch>
        </div>
      </div>

      {years.length === 0 ? (
        <p className="text-sm text-gray-400">Sem dados.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[640px] space-y-1">
            {/* eixo das semanas */}
            <div className="grid gap-[3px]" style={grid}>
              <span />
              {weeks.map((w) => (
                <span key={w} className="text-[10px] text-gray-400 text-center leading-4">
                  {w === 1 || w % 5 === 0 ? w : ""}
                </span>
              ))}
            </div>

            {years.map((y) => {
              const active = y === highlightYear;
              return (
                <div
                  key={y}
                  className={`grid gap-[3px] items-center rounded-md py-0.5 ${active ? "bg-blue-50 ring-1 ring-blue-200" : ""}`}
                  style={grid}
                >
                  <span className={`text-xs pl-1 ${active ? "font-bold text-blue-700" : "text-gray-500"}`}>{y}</span>
                  {weeks.map((w) => {
                    const v = byYear.get(y)?.get(w);
                    const label = `S${String(w).padStart(2, "0")}/${y}`;
                    return (
                      <div
                        key={w}
                        title={v === undefined ? `${label}: sem dado` : `${label}: ${v} caso${v === 1 ? "" : "s"}`}
                        className="h-5 rounded-[3px] transition-transform hover:scale-125 hover:relative hover:z-10"
                        style={{ background: v === undefined ? EMPTY : RISK_COLOR[levelFor(v, thresholds)] }}
                      />
                    );
                  })}
                </div>
              );
            })}

            <p className="text-[10px] text-gray-400 text-center pt-1">Semana epidemiológica</p>
          </div>
        </div>
      )}
    </div>
  );
}
