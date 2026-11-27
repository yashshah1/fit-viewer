export type SegmentGroup =
  | "fastest"
  | "slowest"
  | "halves"
  | "splits"
  | "laps"
  | "selection"
  | "climbs"
  | "descents"
  | "stops";

export type Span = { startDistanceM: number; endDistanceM: number; startSec: number; endSec: number };

export type SegmentStats = {
  /** Missing when the file has no altitude. */
  gapPaceSecPerKm?: number;
  avgHeartRateBpm?: number;
  avgPowerW?: number;
  avgCadenceSpm?: number;
  ascentM?: number;
  descentM?: number;
};

export type Segment = Span &
  SegmentStats & {
  /** Stable across distance-mode changes, so a hovered row stays hovered when the toggle flips. */
  id: string;
  label: string;
  group: SegmentGroup;
  durationSec: number;
  paceSecPerKm: number;
};

export function makeSegment(id: string, label: string, group: SegmentGroup, span: Span): Segment {
  const durationSec = span.endSec - span.startSec;
  const distanceKm = (span.endDistanceM - span.startDistanceM) / 1000;
  return { id, label, group, ...span, durationSec, paceSecPerKm: durationSec / distanceKm };
}
