import type { TrackPoint } from "@/lib/track";
import { GRID_STEP_M, smoothedAltitudeGrid } from "./altitudeGrid";
import { timeAtDistance } from "./interpolate";
import { makeSegment, type Segment } from "./segment";

/** A dip or rise smaller than this doesn't end a climb or descent. */
const REVERSAL_M = 20;
/** Altitude within this of a leg's end counts as the flat run-in or run-out, not the climb. */
const FLAT_TOLERANCE_M = 3;
const MIN_CHANGE_M = 100;
/** Drops long false-flat drifts that pass the height test only because they are long. */
const MIN_GRADE = 0.03;
const MIN_ROLLING_M = 250;

type GridLeg = { fromStep: number; toStep: number };

/** The race's big climbs and descents, each numbered in course order. */
export function climbsAndDescents(track: TrackPoint[]): { climbs: Segment[]; descents: Segment[] } {
  const grid = smoothedAltitudeGrid(track);
  if (!grid) return { climbs: [], descents: [] };

  const { startM, altitudesM } = grid;
  const turns = turningPoints(altitudesM);
  const legs = turns
    .slice(1)
    .map((toStep, index) => trimFlatEnds(altitudesM, { fromStep: turns[index], toStep }))
    .filter((leg) => isBigEnough(altitudesM, leg));

  const toSegment = (leg: GridLeg, number: number, isClimb: boolean) => {
    const startDistanceM = startM + leg.fromStep * GRID_STEP_M;
    const endDistanceM = startM + leg.toStep * GRID_STEP_M;
    const span = {
      startDistanceM,
      endDistanceM,
      startSec: timeAtDistance(track, startDistanceM),
      endSec: timeAtDistance(track, endDistanceM),
    };
    return isClimb
      ? { ...makeSegment(`climb-${number}`, `Climb ${number}`, "terrain", span), terrain: "climb" as const }
      : { ...makeSegment(`descent-${number}`, `Descent ${number}`, "terrain", span), terrain: "descent" as const };
  };
  const isUphill = (leg: GridLeg) => altitudesM[leg.toStep] > altitudesM[leg.fromStep];
  return {
    climbs: legs.filter(isUphill).map((leg, index) => toSegment(leg, index + 1, true)),
    descents: legs.filter((leg) => !isUphill(leg)).map((leg, index) => toSegment(leg, index + 1, false)),
  };
}

/**
 * The stretches between climbs and descents, including before the first and after the last, so the
 * Terrain rows cover the whole course in order. Gaps shorter than MIN_ROLLING_M are just the turn
 * at the top or bottom of a hill, not a section of their own.
 */
export function rollingSections(track: TrackPoint[], climbsAndDescentsInOrder: Segment[]): Segment[] {
  const courseStartM = track[0].distanceM;
  const courseEndM = track[track.length - 1].distanceM;
  const boundaries = [
    courseStartM,
    ...climbsAndDescentsInOrder.flatMap((segment) => [segment.startDistanceM, segment.endDistanceM]),
    courseEndM,
  ];
  const sections: Segment[] = [];
  for (let index = 0; index < boundaries.length; index += 2) {
    const [startDistanceM, endDistanceM] = [boundaries[index], boundaries[index + 1]];
    if (endDistanceM - startDistanceM < MIN_ROLLING_M) continue;
    const number = sections.length + 1;
    const span = { startDistanceM, endDistanceM, startSec: timeAtDistance(track, startDistanceM), endSec: timeAtDistance(track, endDistanceM) };
    sections.push({ ...makeSegment(`rolling-${number}`, `Rolling ${number}`, "terrain", span), terrain: "rolling" });
  }
  return sections;
}

/**
 * Alternating lows and highs of the profile. A new turn is only confirmed once altitude
 * moves back by REVERSAL_M, so small bumps on a long climb don't split it.
 */
function turningPoints(altitudesM: number[]): number[] {
  const turns: number[] = [];
  let direction: "up" | "down" | null = null;
  let highStep = 0;
  let lowStep = 0;
  altitudesM.forEach((altitudeM, step) => {
    if (altitudeM > altitudesM[highStep]) highStep = step;
    if (altitudeM < altitudesM[lowStep]) lowStep = step;
    if (direction !== "down" && altitudesM[highStep] - altitudeM >= REVERSAL_M) {
      if (direction === null) turns.push(lowStep < highStep ? lowStep : 0);
      turns.push(highStep);
      direction = "down";
      lowStep = step;
    } else if (direction !== "up" && altitudeM - altitudesM[lowStep] >= REVERSAL_M) {
      if (direction === null) turns.push(highStep < lowStep ? highStep : 0);
      turns.push(lowStep);
      direction = "up";
      highStep = step;
    }
  });
  turns.push(altitudesM.length - 1);
  return turns;
}

/** Starts the leg where altitude leaves its starting level and ends it where it reaches its final level. */
function trimFlatEnds(altitudesM: number[], { fromStep, toStep }: GridLeg): GridLeg {
  let start = fromStep;
  while (start < toStep && Math.abs(altitudesM[start + 1] - altitudesM[fromStep]) <= FLAT_TOLERANCE_M) start++;
  let end = toStep;
  while (end > start && Math.abs(altitudesM[end - 1] - altitudesM[toStep]) <= FLAT_TOLERANCE_M) end--;
  return { fromStep: start, toStep: end };
}

function isBigEnough(altitudesM: number[], leg: GridLeg): boolean {
  const changeM = Math.abs(altitudesM[leg.toStep] - altitudesM[leg.fromStep]);
  const lengthM = (leg.toStep - leg.fromStep) * GRID_STEP_M;
  return changeM >= MIN_CHANGE_M && changeM / lengthM >= MIN_GRADE;
}
