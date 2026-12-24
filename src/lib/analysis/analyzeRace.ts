import type { TimeSpan, TrackPoint } from "@/lib/track";
import { METRES_PER_UNIT, type Units } from "@/lib/units";
import { beerMile, findBeerMileLegs, officialBeerMileTrack, type BeerMile, type BeerMileLegSpan } from "./beerMile";
import { withCalories } from "./calories";
import { climbsAndDescents, rollingSections } from "./climbs";
import { elevationChange } from "./elevation";
import { extremeWindow, type Extreme } from "./extremeWindow";
import { evenEffortCost, gradeProfile, type GradeProfile } from "./gap";
import { timeAtDistance } from "./interpolate";
import { lapSegments } from "./lapSegments";
import { lapSpread, type LapSpread } from "./lapSpread";
import { splitHalves, type Halves } from "./halves";
import { makeSegment, type Segment } from "./segment";
import { withStats } from "./segmentStats";
import { movingSec, stopSegments } from "./stops";
import { fitTrackOval } from "./trackOval";
import { inTrackMetres, locateOnTrack } from "./trackRace";
import { trackSplits, unitSplits } from "./unitSplits";

export type RoadRaceType = "5k" | "10k" | "half" | "full";
export type TrackRaceType = "track-5000";
export type RaceType = RoadRaceType | TrackRaceType | "beer-mile" | "trail";
/** `course` measures along a course line the race was snapped onto; the caller passes the snapped track. */
export type DistanceMode = "watch" | "official" | "course";

export const OFFICIAL_DISTANCE_M: Record<Exclude<RaceType, "trail">, number> = {
  "5k": 5000,
  "10k": 10000,
  half: 21097.5,
  full: 42195,
  "track-5000": 5000,
  "beer-mile": METRES_PER_UNIT.mi,
};
const ROAD_RACE_TYPES: RoadRaceType[] = ["5k", "10k", "half", "full"];
const TRACK_RACE_TYPES: TrackRaceType[] = ["track-5000"];

export const isTrackRace = (raceType: RaceType): raceType is TrackRaceType =>
  TRACK_RACE_TYPES.some((type) => type === raceType);

/** GPS on a track reads a few percent long; anything further off is a different race. */
const TRACK_DISTANCE_TOLERANCE = 0.15;

/** Rules out longer races before looking for beers: a beer mile with two penalty laps is about 2.4 km. */
const MAX_BEER_MILE_M = 3000;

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
/** A lap, and the two distances runners split a track race by. */
const TRACK_WINDOWS: WindowDistance[] = [
  { name: "400", lengthM: 400 },
  { name: "1k", lengthM: 1000 },
  { name: "mile", lengthM: METRES_PER_UNIT.mi },
];
const LAST_LAP_M = 400;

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
  /** How evenly the laps were run; null except on a track. */
  lapSpread: LapSpread | null;
  /** Null unless this is a beer mile whose beers could be found. */
  beerMile: BeerMile | null;
  totalDistanceM: number;
  totalSec: number;
  /** Total time minus time standing still. */
  movingSec: number;
  ascentM: number;
  descentM: number;
};

export function detectRaceType(track: TrackPoint[]): RaceType {
  const distanceM = track[track.length - 1].distanceM - track[0].distanceM;
  if (distanceM <= MAX_BEER_MILE_M && findBeerMileLegs(trimStationaryFinish(track))) return "beer-mile";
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
  totalKcal?: number,
): RaceAnalysis {
  // The first beer is drunk standing at the start line, so a beer mile keeps its stationary start.
  const runningTrack = raceType === "beer-mile" ? trimStationaryFinish(track) : trimStationaryEnds(track);
  const beerMileLegs = raceType === "beer-mile" ? findBeerMileLegs(runningTrack) : null;
  const measuredTrack = measure(runningTrack, raceType, distanceMode, beerMileLegs);
  const start = measuredTrack[0];
  const finish = measuredTrack[measuredTrack.length - 1];
  const totals = {
    measuredTrack,
    totalDistanceM: finish.distanceM - start.distanceM,
    totalSec: finish.elapsedSec - start.elapsedSec,
    movingSec: movingSec(measuredTrack),
    ...elevationChange(runningTrack),
  };
  const energyProfile = gradeProfile(measuredTrack);
  // Energy cost makes a steep trail descent look far easier than it runs; road hills are too gentle for it to matter.
  const profile = raceType === "trail" ? gradeProfile(measuredTrack, evenEffortCost) : energyProfile;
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
      splits: withCalories(splits, measuredTrack, energyProfile, totalKcal),
      laps: lapRows,
      climbs,
      descents,
      terrain: withCalories(
        [...hills, ...rolling].sort((a, b) => a.startDistanceM - b.startDistanceM),
        measuredTrack,
        energyProfile,
        totalKcal,
      ),
      // GAP of standing still means nothing, so stops get no grade profile.
      stops: withStats(stopSegments(measuredTrack, units), measuredTrack, null),
      segments: [],
      halves: null,
      lapSpread: null,
      beerMile: null,
    };
  }

  if (raceType === "beer-mile") {
    return {
      ...totals,
      profile,
      splits,
      laps: lapRows,
      climbs: [],
      descents: [],
      terrain: [],
      stops: [],
      segments: [],
      halves: null,
      lapSpread: null,
      beerMile: beerMileLegs && beerMile(measuredTrack, beerMileLegs, profile),
    };
  }

  const isTrack = isTrackRace(raceType);
  // A half-marathon window only says something new in a full; in a half it's the whole race.
  const roadWindows = [SHORT_WINDOW[units], ...RACE_WINDOWS, ...(raceType === "full" ? [HALF_WINDOW] : [])];
  const windows = (isTrack ? TRACK_WINDOWS : roadWindows).filter(
    ({ lengthM }) => lengthM <= MAX_WINDOW_SHARE_OF_RACE * OFFICIAL_DISTANCE_M[raceType],
  );
  const halves = splitHalves(measuredTrack);
  const fastest = windowSegments(measuredTrack, "fastest", windows);
  const slowest = windowSegments(measuredTrack, "slowest", windows);
  // The last lap shows the kick, which a fastest-400 window often overlaps but doesn't always catch.
  const lastLap = isTrack ? [lastStretch(measuredTrack, LAST_LAP_M)] : [];

  const segments = withStats([...fastest, ...slowest, ...lastLap, halves.first, halves.second], measuredTrack, profile);
  // In watch mode a "400 m" split is 400 m of the watch's distance, which drifts too far on a track to count as a lap.
  const spread = isTrack && distanceMode === "official" ? lapSpread(trackSplits(measuredTrack, "400 m")) : null;
  return { ...totals, profile, splits, laps: lapRows, climbs: [], descents: [], terrain: [], stops: [], segments, halves, lapSpread: spread, beerMile: null };
}

function lastStretch(track: TrackPoint[], lengthM: number): Segment {
  const finish = track[track.length - 1];
  const startDistanceM = Math.max(track[0].distanceM, finish.distanceM - lengthM);
  return makeSegment(`last-${lengthM}`, `Last ${lengthM}`, "finish", {
    startDistanceM,
    endDistanceM: finish.distanceM,
    startSec: timeAtDistance(track, startDistanceM),
    endSec: finish.elapsedSec,
  });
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
  const finished = trimStationaryFinish(track);
  const firstMovingIndex = finished.findIndex((point) => point.distanceM > finished[0].distanceM);
  return finished.slice(Math.max(firstMovingIndex - 1, 0));
}

function trimStationaryFinish(track: TrackPoint[]): TrackPoint[] {
  const finishDistanceM = track[track.length - 1].distanceM;
  return track.slice(0, track.findIndex((point) => point.distanceM === finishDistanceM) + 1);
}

/**
 * A track race is measured lap by lap where GPS allows, and gets a position on the track wherever
 * the watch had no GPS. Other races are stretched to the official distance in official mode.
 */
function measure(
  track: TrackPoint[],
  raceType: RaceType,
  distanceMode: DistanceMode,
  beerMileLegs: BeerMileLegSpan[] | null,
): TrackPoint[] {
  if (raceType === "trail" || distanceMode === "course") return track;
  if (beerMileLegs) return distanceMode === "official" ? officialBeerMileTrack(track, beerMileLegs) : track;
  const officialDistanceM = OFFICIAL_DISTANCE_M[raceType];
  const located = isTrackRace(raceType) ? locateOnTrack(track, officialDistanceM) : null;
  if (located) return distanceMode === "official" ? inTrackMetres(located) : located.track;
  return distanceMode === "official" ? scaleToDistance(track, officialDistanceM) : track;
}


function scaleToDistance(track: TrackPoint[], targetDistanceM: number): TrackPoint[] {
  const start = track[0].distanceM;
  const scale = targetDistanceM / (track[track.length - 1].distanceM - start);
  return track.map((point) => ({ ...point, distanceM: (point.distanceM - start) * scale }));
}
