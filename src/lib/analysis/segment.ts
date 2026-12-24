import type { BeerMileLeg } from "./beerMile";

export type SegmentGroup =
  | "fastest"
  | "slowest"
  | "halves"
  | "finish"
  | "splits"
  | "laps"
  | "selection"
  | "terrain"
  | "stops"
  | "beerMile";

/** "rolling" is the ground between climbs and descents: it can still rise and fall, just not enough to count. */
export type TerrainKind = "climb" | "descent" | "rolling";

export type Span = { startDistanceM: number; endDistanceM: number; startSec: number; endSec: number };

export type SegmentStats = {
  /** Missing when the file has no altitude. */
  gapPaceSecPerKm?: number;
  avgHeartRateBpm?: number;
  avgPowerW?: number;
  avgCadenceSpm?: number;
  avgStepLengthM?: number;
  avgGroundContactMs?: number;
  ascentM?: number;
  descentM?: number;
  /** The row's share of the watch's calorie total; set on trail splits and Terrain rows only. */
  caloriesKcal?: number;
};

export type Segment = Span &
  SegmentStats & {
  /** Stable across distance-mode changes, so a hovered row stays hovered when the toggle flips. */
  id: string;
  label: string;
  group: SegmentGroup;
  /** Set on the trail Terrain rows only. */
  terrain?: TerrainKind;
  /** Set on beer mile rows only. */
  beerMileLeg?: BeerMileLeg;
  durationSec: number;
  paceSecPerKm: number;
};

export function makeSegment(id: string, label: string, group: SegmentGroup, span: Span): Segment {
  const durationSec = span.endSec - span.startSec;
  const distanceKm = (span.endDistanceM - span.startDistanceM) / 1000;
  return { id, label, group, ...span, durationSec, paceSecPerKm: durationSec / distanceKm };
}
