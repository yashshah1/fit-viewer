"use client";

import type { Halves } from "@/lib/analysis/halves";
import type { Segment, SegmentGroup } from "@/lib/analysis/segment";
import { formatDuration, formatKm } from "@/lib/format";

type Props = {
  segments: Segment[];
  halves: Halves;
  hoveredSegmentId: string | null;
  onHoverSegment: (segmentId: string | null) => void;
};

type Column = {
  header: string;
  title?: string;
  /** Null shows a dash; a column whose values are all null is hidden. */
  value: (segment: Segment) => string | null;
};

const GROUP_ORDER: SegmentGroup[] = ["fastest", "slowest", "halves"];

const STAT_COLUMNS: Column[] = [
  { header: "Pace /km", value: (s) => formatDuration(s.paceSecPerKm) },
  {
    header: "GAP /km",
    title: "Grade-adjusted pace: the flat-ground pace for the same effort (Minetti energy-cost model)",
    value: (s) => (s.gapPaceSecPerKm == null ? null : formatDuration(s.gapPaceSecPerKm)),
  },
  { header: "HR", title: "Average heart rate, bpm", value: (s) => rounded(s.avgHeartRateBpm) },
  { header: "Power", title: "Average power, W", value: (s) => rounded(s.avgPowerW) },
  { header: "Cad", title: "Average cadence while moving, steps per minute", value: (s) => rounded(s.avgCadenceSpm) },
  {
    header: "Elev m",
    title: "Metres climbed and descended",
    value: (s) => (s.ascentM == null ? null : `+${Math.round(s.ascentM)} −${Math.round(s.descentM ?? 0)}`),
  },
];

export function SegmentTable({ segments, halves, hoveredSegmentId, onHoverSegment }: Props) {
  const isNegativeSplit = halves.diffSec < 0;
  const columns = STAT_COLUMNS.filter((column) => segments.some((segment) => column.value(segment) != null));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left tabular-nums">
        <thead className="text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="py-2 font-medium">Split</th>
            <th className="py-2 pl-3 text-right font-medium">Time</th>
            {columns.map((column) => (
              <th key={column.header} title={column.title} className="whitespace-nowrap py-2 pl-3 text-right font-medium">
                {column.header}
              </th>
            ))}
            <th className="py-2 pl-3 text-right font-medium">km</th>
          </tr>
        </thead>
        {GROUP_ORDER.map((group) => (
          <tbody key={group} className="border-t-2 border-zinc-300 dark:border-zinc-700">
            {segments
              .filter((segment) => segment.group === group)
              .map((segment) => (
                <tr
                  key={segment.id}
                  tabIndex={0}
                  onMouseEnter={() => onHoverSegment(segment.id)}
                  onMouseLeave={() => onHoverSegment(null)}
                  onFocus={() => onHoverSegment(segment.id)}
                  onBlur={() => onHoverSegment(null)}
                  className={`cursor-default border-t border-zinc-200 outline-none first:border-t-0 dark:border-zinc-800 ${
                    hoveredSegmentId === segment.id ? "bg-orange-50 dark:bg-orange-950/40" : ""
                  }`}
                >
                  <td className="whitespace-nowrap py-2 pl-1 font-medium">{segment.label}</td>
                  <td className="py-2 pl-3 text-right font-semibold">{formatDuration(segment.durationSec)}</td>
                  {columns.map((column) => (
                    <td key={column.header} className="whitespace-nowrap py-2 pl-3 text-right text-zinc-600 dark:text-zinc-400">
                      {column.value(segment) ?? "–"}
                    </td>
                  ))}
                  <td className="whitespace-nowrap py-2 pl-3 pr-1 text-right text-zinc-600 dark:text-zinc-400">
                    {formatKm(segment.startDistanceM, 1)}–{formatKm(segment.endDistanceM, 1)}
                  </td>
                </tr>
              ))}
          </tbody>
        ))}
      </table>
      <p className={`mt-3 text-sm font-medium ${isNegativeSplit ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-600 dark:text-zinc-400"}`}>
        {isNegativeSplit ? "Negative split" : "Positive split"}: second half {formatDuration(halves.diffSec)}{" "}
        {isNegativeSplit ? "faster" : "slower"} than the first.
      </p>
    </div>
  );
}

function rounded(value: number | undefined): string | null {
  return value == null ? null : String(Math.round(value));
}
