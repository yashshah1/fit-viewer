import { distanceToSegmentM, type PlanarPoint } from "./geometry.mts";
import type { OsmWay } from "./overpass.mts";

const CELL_M = 25;

type Segment = { wayId: number; from: PlanarPoint; to: PlanarPoint };

export type RoadIndex = {
  /** Distance from `point` to each way that passes within `radiusM`, keyed by way id. */
  waysNear(point: PlanarPoint, radiusM: number): Map<number, number>;
};

/** A grid of road segments, because a city bbox holds hundreds of thousands and every sample needs its neighbours. */
export function buildRoadIndex(ways: OsmWay[], project: (position: { lat: number; lon: number }) => PlanarPoint): RoadIndex {
  const cells = new Map<string, Segment[]>();
  for (const way of ways) {
    const points = way.geometry.map(project);
    for (let index = 1; index < points.length; index++) {
      const segment = { wayId: way.id, from: points[index - 1], to: points[index] };
      for (const key of cellKeysAround(segment.from, segment.to, 0)) {
        const bucket = cells.get(key);
        if (bucket) bucket.push(segment);
        else cells.set(key, [segment]);
      }
    }
  }

  return {
    waysNear(point, radiusM) {
      const nearest = new Map<number, number>();
      for (const key of cellKeysAround(point, point, radiusM)) {
        for (const segment of cells.get(key) ?? []) {
          const distanceM = distanceToSegmentM(point, segment.from, segment.to);
          if (distanceM <= radiusM && distanceM < (nearest.get(segment.wayId) ?? Infinity)) {
            nearest.set(segment.wayId, distanceM);
          }
        }
      }
      return nearest;
    },
  };
}

function cellKeysAround(a: PlanarPoint, b: PlanarPoint, marginM: number): string[] {
  const minX = Math.floor((Math.min(a.x, b.x) - marginM) / CELL_M);
  const maxX = Math.floor((Math.max(a.x, b.x) + marginM) / CELL_M);
  const minY = Math.floor((Math.min(a.y, b.y) - marginM) / CELL_M);
  const maxY = Math.floor((Math.max(a.y, b.y) + marginM) / CELL_M);
  const keys: string[] = [];
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) keys.push(`${x},${y}`);
  return keys;
}
