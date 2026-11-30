import type { TimeSpan, TrackPoint } from "@/lib/track";
import { METRES_PER_UNIT, type Units } from "@/lib/units";
import { climbsAndDescents, rollingSections } from "./climbs";
import { elevationChange } from "./elevation";
import { extremeWindow, type Extreme } from "./extremeWindow";
import { gradeProfile, type GradeProfile } from "./gap";
import { lapSegments } from "./lapSegments";
import { splitHalves, type Halves } from "./halves";
import { makeSegment, type Segment } from "./segment";
import { withStats } from "./segmentStats";
import { movingSec, stopSegments } from "./stops";
import { fitTrackOval } from "./trackOval";
import { inTrackMetres, locateOnTrack } from "./trackRace";
import { unitSplits } from "./unitSplits";

export type RoadRaceType = "5k" | "10k" | "half" | "full";
export type RaceType = RoadRaceType | "track-5000" | "trail";
/** `course` measures along a course line the race was snapped onto; the caller passes the snapped track. */
export type DistanceMode = "watch" | "official" | "course";

export const OFFICIAL_DISTANCE_M: Record<Exclude<RaceType, "trail">, number> = {
  "5k": 5000,
  "10k": 10000,
  half: 21097.5,
  full: 42195,
  "track-5000": 5000,
};
const ROAD_RACE_TYPES: RoadRaceType[] = ["5k", "10k", "half", "full"];

/** GPS on a track reads a few percent long; anything further off is a different race. */
const TRACK_DISTANCE_TOLERANCE = 0.15;

// Road races in the sample files climb about 5 m per km; the Squamish 50k climbs 44.
const TRAIL_CLIMB_M_PER_KM = 20;

/** A window covering most of the race would just repeat the race result. */
const MAX_WINDOW_SHARE_OF_RACE = 0.75;

type WindowDistance = { name: string; lengthM: number };

const SHORT_WINDOW: Record<Units, WindowDistance> = {
  km: { name: "1k", lengthM: 1000 },
  mi: { name: "mile", lengthM: METRES_PER_UNIT.mi },
};
/** 5k, 10k and 15k are race distances even where miles are the everyday unit. */
const RACE_WINDOWS: WindowDistance[] = [
  { name: "5k", lengthM: 5000 },
  { name: "10k", lengthM: 10000 },
  { name: "15k", lengthM: 15000 },
];
const HALF_WINDOW: WindowDistance = { name: "half", lengthM: OFFICIAL_DISTANCE_M.half };

export type RaceAnalysis = {
  /** The track the segments were measured on: trimmed, and scaled in official mode. */
  measuredTrack: TrackPoint[];
  /** Fastest/slowest windows and halves; empty for trail races. */
  segments: Segment[];
  /** One row per km or mile. */
  splits: Segment[];
  laps: Segment[];
  /** Kept so stats can be computed later for stretches the user selects. */
  profile: GradeProfile | null;
  /** Climbs, descents and stops are only found on trail races; empty otherwise. */
  climbs: Segment[];
  descents: Segment[];
  /** Climbs, descents and the rolling ground between them, in course order. */
  terrain: Segment[];
  stops: Segment[];
  /** Null for trail races, where the two halves cover different terrain. */
  halves: Halves | null;
  totalDistanceM: number;
  totalSec: number;
  /** Total time minus time standing still. */
  movingSec: number;
  ascentM: number;
  descentM: number;
};

export function detectRaceType(track: TrackPoint[]): RaceType {
  const distanceM = track[track.length - 1].distanceM - track[0].distanceM;
  if (elevationChange(track).ascentM / (distanceM / 1000) > TRAIL_CLIMB_M_PER_KM) return "trail";
  const isNear5000 = Math.abs(distanceM / OFFICIAL_DISTANCE_M["track-5000"] - 1) <= TRACK_DISTANCE_TOLERANCE;
  if (isNear5000 && fitTrackOval(track)) return "track-5000";

  const ratioGap = (type: RoadRaceType) => Math.abs(Math.log(distanceM / OFFICIAL_DISTANCE_M[type]));
  return ROAD_RACE_TYPES.reduce((closest, type) => (ratioGap(type) < ratioGap(closest) ? type : closest));
}

export function analyzeRace(
  track: TrackPoint[],
  raceType: RaceType,
  distanceMode: DistanceMode,
  units: Units = "km",
  laps: TimeSpan[] = [],
): RaceAnalysis {
  const runningTrack = trimStationaryEnds(track);
  const measuredTrack = measure(runningTrack, raceType, distanceMode);
  const start = measuredTrack[0];
  const finish = measuredTrack[measuredTrack.length - 1];
  const totals = {
    measuredTrack,
    totalDistanceM: finish.distanceM - start.distanceM,
    totalSec: finish.elapsedSec - start.elapsedSec,
    movingSec: movingSec(measuredTrack),
    ...elevationChange(measuredTrack),
  };
  const profile = gradeProfile(measuredTrack);
  const splits = withStats(unitSplits(measuredTrack, units), measuredTrack, profile);
  const lapRows = withStats(lapSegments(measuredTrack, laps), measuredTrack, profile);

  if (raceType === "trail") {
    const found = climbsAndDescents(measuredTrack);
    const climbs = withStats(found.climbs, measuredTrack, profile);
    const descents = withStats(found.descents, measuredTrack, profile);
    const hills = [...climbs, ...descents].sort((a, b) => a.startDistanceM - b.startDistanceM);
    const rolling = withStats(rollingSections(measuredTrack, hills), measuredTrack, profile);
    return {
      ...totals,
      profile,
      splits,
      laps: lapRows,
      climbs,
      descents,
      terrain: [...hills, ...rolling].sort((a, b) => a.startDistanceM - b.startDistanceM),
      // GAP of standing still means nothing, so stops get no grade profile.
      stops: withStats(stopSegments(measuredTrack, units), measuredTrack, null),
      segments: [],
      halves: null,
    };
  }

  // A half-marathon window only says something new in a full; in a half it's the whole race.
  const windows = [SHORT_WINDOW[units], ...RACE_WINDOWS, ...(raceType === "full" ? [HALF_WINDOW] : [])].filter(
    ({ lengthM }) => lengthM <= MAX_WINDOW_SHARE_OF_RACE * OFFICIAL_DISTANCE_M[raceType],
  );
  const halves = splitHalves(measuredTrack);
  const fastest = windowSegments(measuredTrack, "fastest", windows);
  const slowest = windowSegments(measuredTrack, "slowest", windows);

  const segments = withStats([...fastest, ...slowest, halves.first, halves.second], measuredTrack, profile);
  return { ...totals, profile, splits, laps: lapRows, climbs: [], descents: [], terrain: [], stops: [], segments, halves };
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
export function trimStationaryEnds(track: TrackPoint[]): TrackPoint[] {
  const startDistanceM = track[0].distanceM;
  const finishDistanceM = track[track.length - 1].distanceM;
  const firstMovingIndex = track.findIndex((point) => point.distanceM > startDistanceM);
  const finishIndex = track.findIndex((point) => point.distanceM === finishDistanceM);
  return track.slice(Math.max(firstMovingIndex - 1, 0), finishIndex + 1);
}

/**
 * A track race is measured lap by lap where GPS allows, and gets a position on the track wherever
 * the watch had no GPS. Other races are stretched to the official distance in official mode.
 */
function measure(track: TrackPoint[], raceType: RaceType, distanceMode: DistanceMode): TrackPoint[] {
  if (raceType === "trail" || distanceMode === "course") return track;
  const officialDistanceM = OFFICIAL_DISTANCE_M[raceType];
  const located = raceType === "track-5000" ? locateOnTrack(track, officialDistanceM) : null;
  if (located) return withoutAltitude(distanceMode === "official" ? inTrackMetres(located) : located.track);
  return distanceMode === "official" ? scaleToDistance(track, officialDistanceM) : track;
}

/** A track is flat, so the altimeter's drift would only show up as false climbs and skew grade-adjusted pace. */
function withoutAltitude(track: TrackPoint[]): TrackPoint[] {
  return track.map((point) => ({ ...point, altitudeM: undefined }));
}

function scaleToDistance(track: TrackPoint[], targetDistanceM: number): TrackPoint[] {
  const start = track[0].distanceM;
  const scale = targetDistanceM / (track[track.length - 1].distanceM - start);
  return track.map((point) => ({ ...point, distanceM: (point.distanceM - start) * scale }));
}
