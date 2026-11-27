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

const GROUP_ORDER: SegmentGroup[] = ["fastest", "slowest", "halves"];

export function SegmentTable({ segments, halves, hoveredSegmentId, onHoverSegment }: Props) {
  const isNegativeSplit = halves.diffSec < 0;
  const hasGap = segments.some((segment) => segment.gapPaceSecPerKm != null);

  return (
    <div>
      <table className="w-full text-left tabular-nums">
        <thead className="text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="py-2 font-medium">Split</th>
            <th className="py-2 text-right font-medium">Time</th>
            <th className="py-2 text-right font-medium">Pace /km</th>
            {hasGap && (
              <th className="py-2 text-right font-medium" title="Grade-adjusted pace: the flat-ground pace for the same effort (Minetti energy-cost model)">
                GAP /km
              </th>
            )}
            <th className="py-2 text-right font-medium">km</th>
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
                  <td className="py-2 pl-1 font-medium">{segment.label}</td>
                  <td className="py-2 text-right font-semibold">{formatDuration(segment.durationSec)}</td>
                  <td className="py-2 text-right text-zinc-600 dark:text-zinc-400">{formatDuration(segment.paceSecPerKm)}</td>
                  {hasGap && (
                    <td className="py-2 text-right text-zinc-600 dark:text-zinc-400">
                      {segment.gapPaceSecPerKm == null ? "–" : formatDuration(segment.gapPaceSecPerKm)}
                    </td>
                  )}
                  <td className="py-2 pr-1 text-right text-zinc-600 dark:text-zinc-400">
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
