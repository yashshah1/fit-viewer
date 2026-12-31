import { analyzeRace, detectRaceType, OFFICIAL_DISTANCE_M, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import { makeSegment } from "@/lib/analysis/segment";
import { segmentStats } from "@/lib/analysis/segmentStats";
import { firstPosition, haversineM, type Position } from "@/lib/geo";
import { raceId, type LoadedRace } from "@/lib/loadedRace";

/** One race in whole-race numbers, for comparing races that don't share a course. */
export type RaceSummary = {
  id: string;
  race: LoadedRace;
  raceType: RaceType;
  distanceM: number;
  /** The distance is the race's official one, whatever the watch measured. */
  isOfficialDistance: boolean;
  totalSec: number;
  paceSecPerKm: number;
  /** Missing when the file has no altitude. */
  gapPaceSecPerKm?: number;
  avgHeartRateBpm?: number;
  /** Metres of flat ground covered per heartbeat, which rises with fitness whatever the hills or the effort. */
  metresPerBeat?: number;
  /** How much longer the second half took; missing for trail races, whose halves cover different terrain. */
  secondHalfDiffSec?: number;
  start: Position | null;
};

export type SummaryDistanceMode = Exclude<DistanceMode, "course">;

/**
 * GPS between towers read one Chicago Marathon as 45.0 km, 7% long, but hardly ever reads short. A run outside
 * these shares of a race distance is a run of its own length.
 */
const MIN_OFFICIAL_SHARE = 0.98;
const MAX_OFFICIAL_SHARE = 1.07;

const summaries = new WeakMap<LoadedRace, Map<SummaryDistanceMode, RaceSummary>>();

/** Races never change once loaded, so each is worked out once per distance mode however often the table is drawn. */
export function raceSummary(race: LoadedRace, distanceMode: SummaryDistanceMode): RaceSummary {
  const known = summaries.get(race) ?? new Map<SummaryDistanceMode, RaceSummary>();
  summaries.set(race, known);
  const summary = known.get(distanceMode) ?? summarize(race, distanceMode);
  known.set(distanceMode, summary);
  return summary;
}

function summarize(race: LoadedRace, distanceMode: SummaryDistanceMode): RaceSummary {
  const raceType = detectRaceType(race.track);
  const isOfficialDistance = distanceMode === "official" && ranOfficialDistance(race, raceType);
  const analysis = analyzeRace(race.track, raceType, isOfficialDistance ? "official" : "watch");
  const { measuredTrack, profile } = analysis;
  const finish = measuredTrack[measuredTrack.length - 1];
  const whole = makeSegment("race", race.name, "selection", {
    startDistanceM: measuredTrack[0].distanceM,
    endDistanceM: finish.distanceM,
    startSec: measuredTrack[0].elapsedSec,
    endSec: finish.elapsedSec,
  });
  const { gapPaceSecPerKm, avgHeartRateBpm } = segmentStats(measuredTrack, whole, profile);
  return {
    id: raceId(race),
    race,
    raceType,
    distanceM: analysis.totalDistanceM,
    isOfficialDistance,
    totalSec: analysis.totalSec,
    paceSecPerKm: whole.paceSecPerKm,
    gapPaceSecPerKm,
    avgHeartRateBpm,
    metresPerBeat: avgHeartRateBpm ? 60_000 / (gapPaceSecPerKm ?? whole.paceSecPerKm) / avgHeartRateBpm : undefined,
    secondHalfDiffSec: analysis.halves?.diffSec,
    start: firstPosition(race.track),
  };
}

function ranOfficialDistance({ track }: LoadedRace, raceType: RaceType): boolean {
  if (raceType === "trail") return false;
  // Both are told apart by their laps rather than their length, and are counted in laps.
  if (raceType === "track-5000" || raceType === "beer-mile") return true;
  const share = (track[track.length - 1].distanceM - track[0].distanceM) / OFFICIAL_DISTANCE_M[raceType];
  return share >= MIN_OFFICIAL_SHARE && share <= MAX_OFFICIAL_SHARE;
}

export type DistanceGroup = {
  id: string;
  kind: "race" | "trail" | "beer-mile";
  /** Set when every race in the group is the same standard distance, to name it by. */
  raceType?: RaceType;
  /** The shortest race's; the rest are within 5% of it. */
  distanceM: number;
  /** Newest first. */
  summaries: RaceSummary[];
};

const SAME_DISTANCE_SHARE = 1.05;

/**
 * Races of about the same length, which is as far as pace and heart rate can be compared directly. Trail races are
 * kept apart from road ones of the same length. The group with the most races comes first.
 */
export function distanceGroups(races: RaceSummary[]): DistanceGroup[] {
  const groups: DistanceGroup[] = [];
  for (const summary of races.toSorted((a, b) => a.distanceM - b.distanceM)) {
    const kind = summary.raceType === "trail" || summary.raceType === "beer-mile" ? summary.raceType : "race";
    const group = groups.findLast((candidate) => candidate.kind === kind);
    if (group && summary.distanceM <= group.distanceM * SAME_DISTANCE_SHARE) group.summaries.push(summary);
    else groups.push({ id: `${kind}-${Math.round(summary.distanceM)}`, kind, distanceM: summary.distanceM, summaries: [summary] });
  }
  for (const group of groups) {
    group.summaries.sort((a, b) => b.race.startMs - a.race.startMs);
    const [{ raceType }] = group.summaries;
    if (group.summaries.every((summary) => summary.isOfficialDistance && summary.raceType === raceType)) group.raceType = raceType;
  }
  return groups.sort((a, b) => b.summaries.length - a.summaries.length || b.distanceM - a.distanceM);
}

/** Start corrals and GPS put the same race's starts a few hundred metres apart. */
const SAME_START_M = 1000;

/** The rest of the group that set off from the same place, so probably ran the same course. */
export function courseMates(summary: RaceSummary, group: DistanceGroup): RaceSummary[] {
  const { start } = summary;
  if (!start) return [];
  return group.summaries.filter((other) => other !== summary && other.start != null && haversineM(start, other.start) <= SAME_START_M);
}
