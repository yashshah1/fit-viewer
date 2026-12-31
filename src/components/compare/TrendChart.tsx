"use client";

import "../chart.css";
import { dateTicks } from "@/lib/chart/scale";
import type { RaceMetric } from "@/lib/compare/raceMetrics";
import type { Units } from "@/lib/units";
import { useElementSize } from "../useElementSize";

/** One race: when it was, and how it did on the metric being followed. */
export type TrendPoint = { id: string; name: string; startMs: number; value: number };

type Props = {
  metric: RaceMetric;
  points: TrendPoint[];
  units: Units;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
};

const HEIGHT = 128;
const MARGIN = { left: 44, right: 24, top: 24, bottom: 20 };
/** Empty space around the points, as a share of the range they cover. */
const PAD_SHARE = 0.2;
/** A value is written by its point only where the one before leaves room for it. */
const MIN_LABEL_GAP_PX = 44;
/** Bigger than the dot, so it doesn't have to be hit exactly. */
const HIT_RADIUS_PX = 14;

/** How one metric changed from race to race. Up is always an improvement, where the metric has one. */
export function TrendChart({ metric, points, units, hoveredId, onHover }: Props) {
  const { ref, width } = useElementSize<HTMLDivElement>();
  const byDate = points.toSorted((a, b) => a.startMs - b.startMs);
  const [firstMs, lastMs] = [byDate[0].startMs, byDate[byDate.length - 1].startMs];
  const [minMs, maxMs] = padded(firstMs, lastMs, 24 * 60 * 60 * 1000);
  const values = byDate.map(({ value }) => value);
  const [min, max] = padded(Math.min(...values), Math.max(...values), Math.min(...values) * 0.01);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (ms: number) => MARGIN.left + ((ms - minMs) / (maxMs - minMs)) * plotWidth;
  const y = (value: number) => {
    const share = (value - min) / (max - min);
    return MARGIN.top + (metric.better === "lower" ? share : 1 - share) * plotHeight;
  };
  const hovered = byDate.find(({ id }) => id === hoveredId);
  const direction = metric.better === "lower" ? "higher is faster" : metric.better === "higher" ? "higher is better" : null;
  return (
    <div ref={ref} style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={`${metric.fullName ?? metric.label} by date`} className="block">
          <text x={0} y={12} className="fill-[var(--chart-text)] text-xs">
            {metric.fullName ?? metric.label} {metric.unit?.(units)}
            {direction && ` · ${direction}`}
          </text>
          {metric.trendTicks!(min, max, 3, units).map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} style={{ stroke: "var(--chart-grid)" }} />
              <text x={MARGIN.left - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-[var(--chart-text)] text-[11px] tabular-nums">
                {metric.format(tick, units)}
              </text>
            </g>
          ))}
          {dateTicks(minMs, maxMs, Math.max(2, Math.floor(plotWidth / 120))).map(({ ms, label }) => (
            <text key={ms} x={x(ms)} y={HEIGHT - 4} textAnchor="middle" className="fill-[var(--chart-text)] text-[11px] tabular-nums">
              {label}
            </text>
          ))}
          <path
            d={byDate.map(({ startMs, value }, index) => `${index === 0 ? "M" : "L"}${x(startMs).toFixed(1)},${y(value).toFixed(1)}`).join("")}
            fill="none"
            style={{ stroke: "var(--chart-series)" }}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {withRoomForLabels(byDate, x).map(({ point: { id, name, startMs, value }, hasLabel }) => (
            <g key={id} onMouseEnter={() => onHover(id)} onMouseLeave={() => onHover(null)}>
              <circle
                cx={x(startMs)}
                cy={y(value)}
                r={id === hoveredId ? 6 : 4}
                style={{ fill: "var(--chart-series)", stroke: "var(--background)" }}
                strokeWidth={2}
              />
              {hasLabel && !hovered && (
                <text x={x(startMs)} y={y(value) - 9} textAnchor="middle" className="fill-[var(--foreground)] text-[11px] tabular-nums">
                  {metric.format(value, units)}
                </text>
              )}
              <circle cx={x(startMs)} cy={y(value)} r={HIT_RADIUS_PX} fill="transparent">
                <title>{`${name}: ${metric.format(value, units)}`}</title>
              </circle>
            </g>
          ))}
          {hovered && (
            <text
              x={x(hovered.startMs)}
              y={y(hovered.value) - 10}
              textAnchor={anchorAt(x(hovered.startMs), width)}
              className="pointer-events-none fill-[var(--foreground)] text-[11px] font-medium tabular-nums"
            >
              {hovered.name} · {metric.format(hovered.value, units)}
            </text>
          )}
        </svg>
      )}
    </div>
  );
}

/** Two races close in time would write their values over each other. */
function withRoomForLabels(points: TrendPoint[], x: (ms: number) => number): { point: TrendPoint; hasLabel: boolean }[] {
  let lastLabelX = -Infinity;
  return points.map((point) => {
    const hasLabel = x(point.startMs) - lastLabelX >= MIN_LABEL_GAP_PX;
    if (hasLabel) lastLabelX = x(point.startMs);
    return { point, hasLabel };
  });
}

/** Keeps a race's name on the chart when it's near either side. */
function anchorAt(xPx: number, width: number): "start" | "middle" | "end" {
  if (xPx < width * 0.2) return "start";
  return xPx > width * 0.8 ? "end" : "middle";
}

function padded(min: number, max: number, smallestSpan: number): [number, number] {
  const pad = Math.max(max - min, smallestSpan) * PAD_SHARE;
  return [min - pad, max + pad];
}
