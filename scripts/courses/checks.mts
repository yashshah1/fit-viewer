import {
  haversineM,
  interpolate,
  pathLengthM,
  percentile,
  planarProjection,
  resample,
  type PlanarPoint,
  type Position,
} from "./geometry.mts";
import type { ParsedGpx } from "./gpx.mts";
import type { OsmWay } from "./overpass.mts";
import { buildRoadIndex, type RoadIndex } from "./roadIndex.mts";

export type Landmark = Position & { label: string };

export type CheckTargets = {
  start: Landmark;
  finish: Landmark;
  /** Turnarounds where the course really does double back; reversals elsewhere fail. */
  turnarounds: Landmark[];
  /**
   * Road centrelines on a course full of turns run longer than the certified racing line. A course may
   * allow more than the default only after checking the extra is spread evenly, since the app stretches
   * the whole line to 42.195 km.
   */
  maxLengthM?: number;
  /** The certified race distance the length limits scale from; defaults to the marathon. */
  officialDistanceM?: number;
  /**
   * Where a course drawn by hand in a route planner came from, for files not built from OSM. Its straight
   * segments join points along the road rather than OSM's vertices, so check 2 (following single OSM ways)
   * doesn't apply and check 1 looks for this link instead of an OSM credit. Check 5 still holds every
   * sample within 15 m of a road.
   */
  routePlannerUrl?: string;
};

export type CheckResult = { label: string; passed: boolean; detail: string };

export type CourseReport = {
  lengthM: number;
  startOffsetM: number;
  finishOffsetM: number;
  maxGapM: number;
  maxVertexSpacingM: number;
  onRoadMaxM: number;
  onRoadP99M: number;
  checks: CheckResult[];
  passed: boolean;
};

export const MARATHON_M = 42_195;
/** Road centrelines can't run shorter than the certified racing line; this allows for rounding at the ends. */
const MAX_SHORT_SHARE = 0.0011;
/** A route planner's straight segments shave corners, so its line can come in a little under the certified distance. */
const MAX_SHORT_SHARE_ROUTE_PLANNER = 0.005;
/** Centrelines run longer than the racing line through turns; beyond this, suspect a doubled or wrong road. */
const MAX_LONG_SHARE = 0.0155;
const LANDMARK_TOLERANCE_M = 150;
/** Two ways meeting closer than this count as joined. */
const MAX_JOIN_GAP_M = 5;
/** How closely a segment must follow one OSM way to count as part of it: well under a lane width. */
const ALONG_WAY_TOLERANCE_M = 3;
const SAMPLE_STEP_M = 10;
const ON_ROAD_TOLERANCE_M = 15;
/** Offsets beyond this are reported as "more than" rather than searched for exactly. */
const ON_ROAD_SEARCH_M = 60;
/** Points of the outbound and return leg this close count as the same line. */
const RETRACE_TOLERANCE_M = 10;
const MAX_REVERSAL_M = 50;
const TURNAROUND_RADIUS_M = 150;

export function checkCourse(gpx: ParsedGpx, targets: CheckTargets, roads: OsmWay[]): CourseReport {
  const project = planarProjection(gpx.path[0]);
  const roadIndex = buildRoadIndex(roads, project);
  const samples = resample(gpx.path, SAMPLE_STEP_M);

  const lengthM = pathLengthM(gpx.path);
  const startOffsetM = haversineM(gpx.path[0], targets.start);
  const finishOffsetM = haversineM(gpx.path[gpx.path.length - 1], targets.finish);
  const continuity = measureContinuity(gpx.path, roadIndex, project);
  const offsets = samples.map((sample) => onRoadOffsetM(project(sample), roadIndex));
  const onRoadMaxM = Math.max(...offsets);
  const onRoadP99M = percentile(offsets, 0.99);
  const officialDistanceM = targets.officialDistanceM ?? MARATHON_M;
  const minLengthM = officialDistanceM * (1 - (targets.routePlannerUrl ? MAX_SHORT_SHARE_ROUTE_PLANNER : MAX_SHORT_SHARE));
  const maxLengthM = targets.maxLengthM ?? officialDistanceM * (1 + MAX_LONG_SHARE);
  const reversals = findReversals(samples).filter(
    (reversal) => !targets.turnarounds.some((turn) => haversineM(turn, reversal.at) <= TURNAROUND_RADIUS_M),
  );

  const checks: CheckResult[] = [
    provenanceCheck(gpx, targets.routePlannerUrl),
    {
      label: "2 continuous",
      passed: targets.routePlannerUrl != null || continuity.breaks.length === 0,
      detail: targets.routePlannerUrl
        ? `not applied to a route-planner line (longest segment ${formatM(continuity.maxVertexSpacingM)}); check 5 holds it to the road`
        : `max gap ${formatM(continuity.maxGapM)}, longest segment ${formatM(continuity.maxVertexSpacingM)}` +
          continuity.breaks.slice(0, 3).map((problem) => `; ${problem}`).join(""),
    },
    {
      label: "3 length",
      passed: lengthM >= minLengthM && lengthM <= maxLengthM,
      detail: `${(lengthM / 1000).toFixed(3)} km (allowed ${(minLengthM / 1000).toFixed(3)}-${(maxLengthM / 1000).toFixed(3)})`,
    },
    {
      label: "4 start/finish",
      passed: startOffsetM <= LANDMARK_TOLERANCE_M && finishOffsetM <= LANDMARK_TOLERANCE_M,
      detail: `start ${formatM(startOffsetM)} from ${targets.start.label}, finish ${formatM(finishOffsetM)} from ${targets.finish.label}`,
    },
    {
      label: "5 on road",
      passed: onRoadMaxM <= ON_ROAD_TOLERANCE_M,
      detail: `max ${formatOffset(onRoadMaxM)}, p99 ${formatOffset(onRoadP99M)} over ${samples.length} samples` + offRoadExample(samples, offsets),
    },
    {
      label: "6 no reversals",
      passed: reversals.length === 0,
      detail:
        reversals.length === 0
          ? "none outside known turnarounds"
          : reversals.map(({ at, lengthM }) => `${formatM(lengthM)} at ${formatPosition(at)}`).join("; "),
    },
  ];

  return {
    lengthM,
    startOffsetM,
    finishOffsetM,
    maxGapM: continuity.maxGapM,
    maxVertexSpacingM: continuity.maxVertexSpacingM,
    onRoadMaxM,
    onRoadP99M,
    checks,
    passed: checks.every((check) => check.passed),
  };
}

/**
 * A GPX can't prove where its points came from, so this relies on the file declaring its source: OSM, or
 * the route-planner link its course entry names. Timestamps on track points are the mark of a raw recording.
 */
function provenanceCheck(gpx: ParsedGpx, routePlannerUrl: string | undefined): CheckResult {
  const declaresSource = routePlannerUrl ? gpx.sourceUrl === routePlannerUrl : /OpenStreetMap/i.test(gpx.copyrightAuthor ?? "");
  const problems = [
    ...(declaresSource
      ? []
      : [routePlannerUrl ? `metadata doesn't link to ${routePlannerUrl}` : "metadata doesn't credit OpenStreetMap as the geometry source"]),
    ...(gpx.hasTimestamps ? ["track points carry timestamps, so it looks like a recording"] : []),
  ];
  return {
    label: routePlannerUrl ? "1 declared source" : "1 OSM geometry",
    passed: problems.length === 0,
    detail: problems.length === 0 ? (gpx.description || gpx.sourceUrl || "declared OSM source") : problems.join("; "),
  };
}

type Continuity = { maxGapM: number; maxVertexSpacingM: number; breaks: string[] };

/**
 * Every segment of OSM-derived geometry lies on one way. A segment off every way is a jump between
 * ways (allowed up to 5 m). This also covers the 100 m vertex-spacing rule: a long segment passes
 * only when one way runs straight beneath it, so it can't be cutting a corner.
 */
function measureContinuity(path: Position[], roadIndex: RoadIndex, project: (position: Position) => PlanarPoint): Continuity {
  let maxGapM = 0;
  let maxVertexSpacingM = 0;
  const breaks: string[] = [];
  for (let index = 1; index < path.length; index++) {
    const spacingM = haversineM(path[index - 1], path[index]);
    maxVertexSpacingM = Math.max(maxVertexSpacingM, spacingM);
    if (liesAlongOneWay(path[index - 1], path[index], spacingM, roadIndex, project)) continue;
    maxGapM = Math.max(maxGapM, spacingM);
    if (spacingM > MAX_JOIN_GAP_M) breaks.push(`${formatM(spacingM)} jump off any single way at ${formatPosition(path[index])}`);
  }
  return { maxGapM, maxVertexSpacingM, breaks };
}

function liesAlongOneWay(
  from: Position,
  to: Position,
  spacingM: number,
  roadIndex: RoadIndex,
  project: (position: Position) => PlanarPoint,
): boolean {
  const stepCount = Math.max(1, Math.ceil(spacingM / SAMPLE_STEP_M));
  let candidateWays: Set<number> | null = null;
  for (let step = 0; step <= stepCount; step++) {
    const near = roadIndex.waysNear(project(interpolate(from, to, step / stepCount)), ALONG_WAY_TOLERANCE_M);
    candidateWays = new Set([...near.keys()].filter((wayId) => candidateWays?.has(wayId) ?? true));
    if (candidateWays.size === 0) return false;
  }
  return true;
}

function onRoadOffsetM(point: PlanarPoint, roadIndex: RoadIndex): number {
  for (const radiusM of [ON_ROAD_TOLERANCE_M, ON_ROAD_SEARCH_M]) {
    const near = roadIndex.waysNear(point, radiusM);
    if (near.size > 0) return Math.min(...near.values());
  }
  return Infinity;
}

type Reversal = { at: Position; lengthM: number };

/** Places where the line turns back along itself, measured by how far both legs stay together. */
function findReversals(samples: Position[]): Reversal[] {
  const reversals: Reversal[] = [];
  for (let pivot = 1; pivot < samples.length - 1; pivot++) {
    const retracedSteps = Math.max(retraceAround(samples, pivot, 0), retraceAround(samples, pivot, 1));
    const lengthM = retracedSteps * SAMPLE_STEP_M;
    if (lengthM > MAX_REVERSAL_M) {
      reversals.push({ at: samples[pivot], lengthM });
      pivot += retracedSteps;
    }
  }
  return reversals;
}

/** `pairOffset` 1 checks a turn that falls between two samples rather than on one. */
function retraceAround(samples: Position[], pivot: number, pairOffset: number): number {
  let steps = 0;
  while (
    pivot - steps - 1 >= 0 &&
    pivot + pairOffset + steps + 1 < samples.length &&
    haversineM(samples[pivot - steps - 1], samples[pivot + pairOffset + steps + 1]) <= RETRACE_TOLERANCE_M
  ) {
    steps++;
  }
  return steps;
}

function offRoadExample(samples: Position[], offsets: number[]): string {
  const worst = offsets.indexOf(Math.max(...offsets));
  return offsets[worst] > ON_ROAD_TOLERANCE_M ? `; worst at ${formatPosition(samples[worst])}` : "";
}

function formatM(metres: number): string {
  return `${metres.toFixed(1)} m`;
}

function formatOffset(metres: number): string {
  return Number.isFinite(metres) ? formatM(metres) : `> ${ON_ROAD_SEARCH_M} m`;
}

function formatPosition({ lat, lon }: Position): string {
  return `${lat.toFixed(5)},${lon.toFixed(5)}`;
}
