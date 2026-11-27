import type { TrackPoint } from "@/lib/track";
import { extremeWindow, type Extreme } from "./extremeWindow";
import { splitHalves, type Halves } from "./halves";
import { makeSegment, type Segment } from "./segment";

export type RaceType = "half" | "full";
export type DistanceMode = "watch" | "official";

export const OFFICIAL_DISTANCE_M: Record<RaceType, number> = { half: 21097.5, full: 42195 };

type WindowDistance = { name: string; lengthM: number };

const WINDOW_DISTANCES: WindowDistance[] = [
  { name: "1k", lengthM: 1000 },
  { name: "5k", lengthM: 5000 },
  { name: "10k", lengthM: 10000 },
  { name: "15k", lengthM: 15000 },
];
const HALF_WINDOW: WindowDistance = { name: "half", lengthM: OFFICIAL_DISTANCE_M.half };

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
  const fastest = windowSegments(measuredTrack, "fastest", [
    ...WINDOW_DISTANCES,
    ...(raceType === "full" ? [HALF_WINDOW] : []),
  ]);
  const slowest = windowSegments(measuredTrack, "slowest", WINDOW_DISTANCES);

  return {
    measuredTrack,
    segments: [...fastest, ...slowest, halves.first, halves.second],
    halves,
    totalDistanceM: halves.second.endDistanceM - halves.first.startDistanceM,
    totalSec: halves.second.endSec - halves.first.startSec,
  };
}

function windowSegments(track: TrackPoint[], extreme: Extreme, distances: WindowDistance[]): Segment[] {
  return distances.flatMap(({ name, lengthM }) => {
    const span = extremeWindow(track, lengthM, extreme);
    const label = `${extreme === "fastest" ? "Fastest" : "Slowest"} ${name}`;
    return span ? [makeSegment(`${extreme}-${name}`, label, extreme, span)] : [];
  });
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
