import { useMemo } from "react";
import type { RaceAnalysis } from "@/lib/analysis/analyzeRace";
import { gaitTotals, type GaitTotals } from "@/lib/analysis/gait";
import { zoneTimesByTerrain } from "@/lib/analysis/hrZones";
import { formatDuration } from "@/lib/format";
import type { ParsedRace } from "@/lib/track";
import { HrZoneTable } from "./HrZoneTable";

type Props = {
  analysis: RaceAnalysis;
  race: ParsedRace;
};

export function TrailSummary({ analysis, race }: Props) {
  const { measuredTrack, climbs, descents } = analysis;
  const { gaitSpans, hrZoneBoundariesBpm } = race;
  const totals = useMemo(() => gaitTotals(measuredTrack, gaitSpans), [measuredTrack, gaitSpans]);
  const zoneTimes = useMemo(
    () => zoneTimesByTerrain(measuredTrack, hrZoneBoundariesBpm, climbs, descents),
    [measuredTrack, hrZoneBoundariesBpm, climbs, descents],
  );
  if (!totals && !zoneTimes) return null;

  return (
    <div className="flex flex-col gap-3">
      {totals && <GaitLine totals={totals} isFromWatch={gaitSpans.length > 0} />}
      {zoneTimes && <HrZoneTable times={zoneTimes} boundariesBpm={hrZoneBoundariesBpm} />}
    </div>
  );
}

function GaitLine({ totals, isFromWatch }: { totals: GaitTotals; isFromWatch: boolean }) {
  const totalSec = totals.run + totals.hike + totals.stand;
  const share = (seconds: number) => `${Math.round((seconds / totalSec) * 100)}%`;
  const source = isFromWatch ? "From the watch's run/walk detection" : "Estimated from cadence: 140 spm and up is running";
  return (
    <p title={source} className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">
      Run {formatDuration(totals.run)} ({share(totals.run)}) · Hike {formatDuration(totals.hike)} ({share(totals.hike)}) ·
      Stand {formatDuration(totals.stand)}
    </p>
  );
}
