import type { TrackPoint } from "@/lib/track";
import { fastestWindow } from "./fastestWindow";
import { splitHalves, type Halves } from "./halves";
import type { Segment } from "./segment";

export type RaceType = "half" | "full";
export type DistanceMode = "watch" | "official";

export const OFFICIAL_DISTANCE_M: Record<RaceType, number> = { half: 21097.5, full: 42195 };

export type RaceAnalysis = {
  /** The track the segments were measured on: trimmed, and scaled in official mode. */
  measuredTrack: TrackPoint[];
  segments: Segment[];
  halves: Halves;
  totalDistanceM: number;
  totalSec: number;
};

export function detectRaceType(track: TrackPoint[]): RaceType {
  const watchDistanceM = track[track.length - 1].distanceM;
  const halfGap = Math.abs(watchDistanceM - OFFICIAL_DISTANCE_M.half);
  const fullGap = Math.abs(watchDistanceM - OFFICIAL_DISTANCE_M.full);
  return halfGap <= fullGap ? "half" : "full";
}

export function analyzeRace(
  track: TrackPoint[],
  raceType: RaceType,
  distanceMode: DistanceMode,
): RaceAnalysis {
  const runningTrack = trimStationaryEnds(track);
  const measuredTrack =
    distanceMode === "official"
      ? scaleToDistance(runningTrack, OFFICIAL_DISTANCE_M[raceType])
      : runningTrack;

  const halves = splitHalves(measuredTrack);
  const fastest = [
    fastestWindow(measuredTrack, 5000, "fastest5k", "Fastest 5k"),
    fastestWindow(measuredTrack, 10000, "fastest10k", "Fastest 10k"),
    raceType === "full"
      ? fastestWindow(measuredTrack, OFFICIAL_DISTANCE_M.half, "fastestHalf", "Fastest half")
      : null,
  ].filter((segment): segment is Segment => segment !== null);

  return {
    measuredTrack,
    segments: [...fastest, halves.first, halves.second],
    halves,
    totalDistanceM: halves.second.endDistanceM - halves.first.startDistanceM,
    totalSec: halves.second.endSec - halves.first.startSec,
  };
}

/**
 * Drops time spent standing still before the start line and after the finish,
 * since watches are often started in the corral and stopped well after finishing.
 */
function trimStationaryEnds(track: TrackPoint[]): TrackPoint[] {
  const startDistanceM = track[0].distanceM;
  const finishDistanceM = track[track.length - 1].distanceM;
  const firstMovingIndex = track.findIndex((point) => point.distanceM > startDistanceM);
  const finishIndex = track.findIndex((point) => point.distanceM === finishDistanceM);
  return track.slice(Math.max(firstMovingIndex - 1, 0), finishIndex + 1);
}

function scaleToDistance(track: TrackPoint[], targetDistanceM: number): TrackPoint[] {
  const start = track[0].distanceM;
  const scale = targetDistanceM / (track[track.length - 1].distanceM - start);
  return track.map((point) => ({ ...point, distanceM: (point.distanceM - start) * scale }));
}
