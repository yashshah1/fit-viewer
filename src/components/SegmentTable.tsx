"use client";

import type { Halves } from "@/lib/analysis/halves";
import type { Segment, SegmentId } from "@/lib/analysis/segment";
import { formatDuration, formatKm, formatPace } from "@/lib/format";

type Props = {
  segments: Segment[];
  halves: Halves;
  hoveredSegmentId: SegmentId | null;
  onHoverSegment: (segmentId: SegmentId | null) => void;
};

export function SegmentTable({ segments, halves, hoveredSegmentId, onHoverSegment }: Props) {
  const isNegativeSplit = halves.diffSec < 0;

  return (
    <div>
      <table className="w-full text-left tabular-nums">
        <thead className="text-xs uppercase tracking-wide text-zinc-500">
          <tr>
            <th className="py-2 font-medium">Split</th>
            <th className="py-2 text-right font-medium">Time</th>
            <th className="py-2 text-right font-medium">Pace</th>
            <th className="py-2 text-right font-medium">km</th>
          </tr>
        </thead>
        <tbody>
          {segments.map((segment) => (
            <tr
              key={segment.id}
              tabIndex={0}
              onMouseEnter={() => onHoverSegment(segment.id)}
              onMouseLeave={() => onHoverSegment(null)}
              onFocus={() => onHoverSegment(segment.id)}
              onBlur={() => onHoverSegment(null)}
              className={`cursor-default border-t border-zinc-200 outline-none dark:border-zinc-800 ${
                hoveredSegmentId === segment.id ? "bg-orange-50 dark:bg-orange-950/40" : ""
              }`}
            >
              <td className="py-2.5 pl-1 font-medium">{segment.label}</td>
              <td className="py-2.5 text-right font-semibold">{formatDuration(segment.durationSec)}</td>
              <td className="py-2.5 text-right text-zinc-600 dark:text-zinc-400">{formatPace(segment.paceSecPerKm)}</td>
              <td className="py-2.5 pr-1 text-right text-zinc-600 dark:text-zinc-400">
                {formatKm(segment.startDistanceM, 1)}–{formatKm(segment.endDistanceM, 1)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={`mt-3 text-sm font-medium ${isNegativeSplit ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-600 dark:text-zinc-400"}`}>
        {isNegativeSplit ? "Negative split" : "Positive split"}: second half {formatDuration(halves.diffSec)}{" "}
        {isNegativeSplit ? "faster" : "slower"} than the first.
      </p>
    </div>
  );
}
