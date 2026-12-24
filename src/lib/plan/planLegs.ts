import type { RaceAnalysis } from "@/lib/analysis/analyzeRace";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import { makeSegment, type Segment, type Span, type TerrainKind } from "@/lib/analysis/segment";
import { withStats } from "@/lib/analysis/segmentStats";
import type { TrackPoint } from "@/lib/track";

export type PlanLegKind = TerrainKind | "stretch" | "aid";

/** Timed from the previous effort, so a plan with no changes is that race run again. */
export type PlanLeg = Segment & { kind: PlanLegKind };

/** Nobody plans a few hundred metres on its own, so shorter pieces join the leg beside them. */
const MIN_LEG_M = 750;
/** Runners shuffle around an aid station, which the watch records as several stops. */
const SAME_AID_STATION_M = 200;
const SHORT_RACE_M = 15000;

/** The previous effort's legs, with an aid station wherever the runner stopped. */
export function planLegs({ measuredTrack, terrain, stops }: RaceAnalysis): PlanLeg[] {
  return cutIntoLegs(measuredTrack, terrain, mergeStops(stops));
}

/** A stop on the track; `id` is set when the runner placed it, so edits can find it again. */
export type AidSpan = Span & { id?: string };

/**
 * Legs that cover the whole course in order. Running legs end at each aid station, because runners plan
 * from one to the next and need to know when they'll arrive.
 */
export function cutIntoLegs(track: TrackPoint[], terrain: Segment[], aidStations: AidSpan[]): PlanLeg[] {
  const start = track[0];
  const finish = track[track.length - 1];
  const boundariesM =
    terrain.length > 0
      ? terrain.flatMap((hill) => [hill.startDistanceM, hill.endDistanceM])
      : evenBoundaries(start.distanceM, finish.distanceM - start.distanceM);

  const legs: PlanLeg[] = [];
  let from = { distanceM: start.distanceM, sec: Math.round(start.elapsedSec) };
  const addRunningLegsTo = (endM: number, endSec: number) => {
    for (const cutM of [...cutsBetween(from.distanceM, endM, boundariesM), endM]) {
      const cutSec = cutM === endM ? Math.round(endSec) : Math.round(timeAtDistance(track, cutM));
      const span = { startDistanceM: from.distanceM, endDistanceM: cutM, startSec: from.sec, endSec: cutSec };
      if (cutM > from.distanceM) legs.push(toLeg(`from-${Math.round(from.distanceM)}`, mainTerrain(span, terrain), span));
      from = { distanceM: cutM, sec: cutSec };
    }
  };
  for (const stop of aidStations) {
    addRunningLegsTo(stop.startDistanceM, stop.startSec);
    const { id = `aid-${Math.round(stop.startDistanceM)}`, ...stopSpan } = stop;
    const span = { ...stopSpan, startSec: from.sec, endSec: Math.round(stop.endSec) };
    legs.push(toLeg(id, "aid", span));
    from = { distanceM: stop.endDistanceM, sec: span.endSec };
  }
  addRunningLegsTo(finish.distanceM, finish.elapsedSec);

  const stats = withStats(legs, track, null);
  return legs.map((leg, index) => ({ ...stats[index], kind: leg.kind }));
}

function toLeg(id: string, kind: PlanLegKind, span: Span): PlanLeg {
  return { ...makeSegment(id, "", kind === "aid" ? "stops" : "terrain", span), kind };
}

function mergeStops(stops: Segment[]): Span[] {
  const merged: Span[] = [];
  for (const { startDistanceM, endDistanceM, startSec, endSec } of stops) {
    const previous = merged[merged.length - 1];
    if (previous && startDistanceM - previous.endDistanceM <= SAME_AID_STATION_M) {
      previous.endDistanceM = endDistanceM;
      previous.endSec = endSec;
    } else {
      merged.push({ startDistanceM, endDistanceM, startSec, endSec });
    }
  }
  return merged;
}

/** A road race has no big hills to cut at, so it's planned in the stretches runners take splits by. */
function evenBoundaries(startM: number, totalDistanceM: number): number[] {
  const stepM = totalDistanceM <= SHORT_RACE_M ? 1000 : 5000;
  const count = Math.floor(totalDistanceM / stepM);
  return Array.from({ length: count }, (_, index) => startM + (index + 1) * stepM);
}

function cutsBetween(startM: number, endM: number, boundariesM: number[]): number[] {
  const cuts: number[] = [];
  let previousM = startM;
  for (const boundaryM of boundariesM) {
    if (boundaryM - previousM < MIN_LEG_M || endM - boundaryM < MIN_LEG_M) continue;
    cuts.push(boundaryM);
    previousM = boundaryM;
  }
  return cuts;
}

/** The terrain covering most of the span, since joining short pieces can leave a bit of another at either end. */
function mainTerrain(span: Span, terrain: Segment[]): PlanLegKind {
  const overlapM = (hill: Segment) =>
    Math.min(span.endDistanceM, hill.endDistanceM) - Math.max(span.startDistanceM, hill.startDistanceM);
  if (terrain.length === 0) return "stretch";
  return terrain.reduce((most, hill) => (overlapM(hill) > overlapM(most) ? hill : most)).terrain ?? "rolling";
}
