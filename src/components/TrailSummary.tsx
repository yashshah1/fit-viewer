import { useMemo } from "react";
import { gaitTotals } from "@/lib/analysis/gait";
import { formatDuration } from "@/lib/format";
import type { GaitSpan, TrackPoint } from "@/lib/track";

type Props = {
  measuredTrack: TrackPoint[];
  gaitSpans: GaitSpan[];
};

export function TrailSummary({ measuredTrack, gaitSpans }: Props) {
  const totals = useMemo(() => gaitTotals(measuredTrack, gaitSpans), [measuredTrack, gaitSpans]);
  if (!totals) return null;

  const totalSec = totals.run + totals.hike + totals.stand;
  const share = (seconds: number) => `${Math.round((seconds / totalSec) * 100)}%`;
  const source = gaitSpans.length > 0 ? "From the watch's run/walk detection" : "Estimated from cadence: 140 spm and up is running";
  return (
    <p title={source} className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">
      Run {formatDuration(totals.run)} ({share(totals.run)}) · Hike {formatDuration(totals.hike)} ({share(totals.hike)}) ·
      Stand {formatDuration(totals.stand)}
    </p>
  );
}
