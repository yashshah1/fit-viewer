import { detectRaceType, OFFICIAL_DISTANCE_M } from "@/lib/analysis/analyzeRace";
import { climbsAndDescents, rollingSections } from "@/lib/analysis/climbs";
import { flatEquivalentAt, gradeProfile, minettiCost } from "@/lib/analysis/gap";
import type { Segment } from "@/lib/analysis/segment";
import { stretchCourse, type CourseRoute } from "@/lib/course/parseCourseGpx";
import type { TrackPoint } from "@/lib/track";
import { METRES_PER_UNIT, type Units } from "@/lib/units";
import { cutIntoLegs, type PlanLeg } from "./planLegs";

export type AidStation = { id: string; distanceM: number; stopSec: number };

export type CourseSetup = {
  goalSec: number;
  /** In course order. */
  aidStations: AidStation[];
  /** How much the weather slows the runner at a time on the race clock: 0.05 is 5% slower. Null ignores the weather. */
  slowdownAt: ((clockSec: number) => number) | null;
};

export type CoursePlan = {
  legs: PlanLeg[];
  /** The part of the goal time that's down to the weather. */
  weatherCostSec: number;
};

/** Gives a stop some course of its own, so a gel taken there belongs to the aid station and not the next leg. */
const AID_LENGTH_M = 10;

/** Runners gain at most 12% downhill, at a 9% grade, by the heart rates in Strava's 2017 pace model. */
const BEST_DOWNHILL_GRADE = 0.09;
const BEST_DOWNHILL_GAIN = 0.12;
/** Past that grade braking and footing take over. Fitted to four Squamish trail races, where Strava's curve ran descents too fast. */
const STEEP_DOWNHILL_COST = 4;

/**
 * How much longer a stretch takes at an even effort than flat ground does. Uphill follows energy cost, but
 * downhill energy cost falls to half, a pace nobody holds on a trail.
 */
export function evenEffortCost(grade: number): number {
  if (grade >= 0) return minettiCost(grade) / minettiCost(0);
  const downhill = -grade;
  if (downhill <= BEST_DOWNHILL_GRADE) return 1 - BEST_DOWNHILL_GAIN * (downhill / BEST_DOWNHILL_GRADE);
  return 1 - BEST_DOWNHILL_GAIN + (downhill - BEST_DOWNHILL_GRADE) * STEEP_DOWNHILL_COST;
}

/** A road race's course is drawn a little off its certified distance, which is what the runner's goal is for. */
export function atOfficialDistance(course: CourseRoute): CourseRoute {
  const raceType = detectRaceType(course.points);
  return raceType === "trail" ? course : stretchCourse(course, OFFICIAL_DISTANCE_M[raceType]);
}

/** 6:00/km on the flat. */
const EASY_PACE_SEC_PER_M = 0.36;

/** An easy-going finish time, only used to tell whether a goal of "4:30" means hours or minutes. */
export function roughFinishSec(course: TrackPoint[]): number {
  return effortBetween(course, course[0].distanceM, course[course.length - 1].distanceM) * EASY_PACE_SEC_PER_M;
}

function effortBetween(course: TrackPoint[], startM: number, endM: number): number {
  const profile = gradeProfile(course, evenEffortCost);
  return profile ? flatEquivalentAt(profile, endM) - flatEquivalentAt(profile, startM) : endM - startM;
}

/** Slowing for the heat moves later legs into other hours, so times settle over a few passes. */
const WEATHER_PASSES = 4;

/**
 * The course run at an even effort to finish on the goal, stops included. This is what a new course has
 * instead of a last time: the plan every slider starts from.
 */
export function planCourse(course: TrackPoint[], { goalSec, aidStations, slowdownAt }: CourseSetup): CoursePlan {
  const profile = gradeProfile(course, evenEffortCost);
  const stopEdgesM = aidStations.flatMap(({ distanceM }) => [distanceM, distanceM + AID_LENGTH_M]);
  const points = [...course, ...stopEdgesM.map((distanceM) => ({ distanceM, elapsedSec: 0 }) as TrackPoint)]
    .sort((a, b) => a.distanceM - b.distanceM)
    .filter((point, index, all) => index === 0 || point.distanceM > all[index - 1].distanceM);

  const effortAt = (distanceM: number) => (profile ? flatEquivalentAt(profile, distanceM) : distanceM);
  const stoppedSecBy = (distanceM: number) =>
    aidStations.reduce(
      (sum, station) => sum + station.stopSec * Math.min(1, Math.max(0, (distanceM - station.distanceM) / AID_LENGTH_M)),
      0,
    );
  const runningSec = goalSec - aidStations.reduce((sum, { stopSec }) => sum + stopSec, 0);
  const isInAid = (distanceM: number) => aidStations.some((station) => distanceM >= station.distanceM && distanceM < station.distanceM + AID_LENGTH_M);
  const efforts = points
    .slice(1)
    .map((point, index) => (isInAid(points[index].distanceM) ? 0 : effortAt(point.distanceM) - effortAt(points[index].distanceM)));
  const coolEffort = efforts.reduce((sum, effort) => sum + effort, 0);

  let clocksSec = points.map(() => 0);
  let slowedEffort = coolEffort;
  for (let pass = 0; pass < (slowdownAt ? WEATHER_PASSES : 1); pass++) {
    const slowed = efforts.map((effort, index) => effort * (1 + (slowdownAt && pass > 0 ? slowdownAt(clocksSec[index]) : 0)));
    slowedEffort = slowed.reduce((sum, effort) => sum + effort, 0);
    let effortSoFar = 0;
    clocksSec = points.map((point, index) => {
      if (index > 0) effortSoFar += slowed[index - 1];
      return runningSec * (effortSoFar / slowedEffort) + stoppedSecBy(point.distanceM);
    });
  }

  const track = points.map((point, index) => ({ ...point, elapsedSec: clocksSec[index] }));
  const aidSpans = aidStations.map(({ id, distanceM }) => ({
    id,
    startDistanceM: distanceM,
    endDistanceM: distanceM + AID_LENGTH_M,
    startSec: clocksSec[points.findIndex((point) => point.distanceM === distanceM)],
    endSec: clocksSec[points.findIndex((point) => point.distanceM === distanceM + AID_LENGTH_M)],
  }));
  return { legs: cutIntoLegs(track, bigHills(track), aidSpans), weatherCostSec: runningSec * (1 - coolEffort / slowedEffort) };
}

/** Climbs, descents and the ground between, as the review's Terrain tab has them; empty on a road course. */
function bigHills(track: TrackPoint[]): Segment[] {
  if (detectRaceType(track) !== "trail") return [];
  const { climbs, descents } = climbsAndDescents(track);
  const hills = [...climbs, ...descents].sort((a, b) => a.startDistanceM - b.startDistanceM);
  return [...hills, ...rollingSections(track, hills)].sort((a, b) => a.startDistanceM - b.startDistanceM);
}

/** Two tables closer than this are one aid station, and one this close to either end isn't on the way. */
const MIN_AID_GAP_M = 100;

export function canPlaceAid(distanceM: number, course: TrackPoint[], others: Pick<AidStation, "distanceM">[]): boolean {
  const isOnCourse = distanceM - course[0].distanceM >= MIN_AID_GAP_M && course[course.length - 1].distanceM - distanceM >= MIN_AID_GAP_M;
  return isOnCourse && others.every((other) => Math.abs(other.distanceM - distanceM) >= MIN_AID_GAP_M);
}

/**
 * Reads aid stations typed as "8.7, 19.6, 24.5", the way race websites list them. Entries that aren't on the
 * course or repeat a station are handed back so the page can say so.
 */
export function readAidDistances(
  text: string,
  units: Units,
  course: TrackPoint[],
  existing: AidStation[],
): { distancesM: number[]; rejected: string[] } {
  const distancesM: number[] = [];
  const rejected: string[] = [];
  for (const entry of text.split(/[\s,;]+/).filter(Boolean)) {
    const distanceM = Number(entry) * METRES_PER_UNIT[units];
    const placed = [...existing, ...distancesM.map((placedM) => ({ distanceM: placedM }))];
    if (canPlaceAid(distanceM, course, placed)) distancesM.push(distanceM);
    else rejected.push(entry);
  }
  return { distancesM, rejected };
}
