import type { TrackPoint } from "@/lib/track";
import type { Span } from "./segment";

export type Terrain = "climbs" | "descents" | "other";

/** Seconds per zone for each terrain, indexed like the watch's zones: below Z1, Z1–Z5, above max. */
export type ZoneTimesByTerrain = Record<Terrain, number[]>;

/** Counts a reading equal to a boundary in the zone above, which matches Garmin's own totals. */
function hrZoneIndex(heartRateBpm: number, boundariesBpm: number[]): number {
  return boundariesBpm.filter((boundaryBpm) => heartRateBpm >= boundaryBpm).length;
}

/** Null when the file has no zones or no heart rate. */
export function zoneTimesByTerrain(
  track: TrackPoint[],
  boundariesBpm: number[],
  climbs: Span[],
  descents: Span[],
): ZoneTimesByTerrain | null {
  if (boundariesBpm.length === 0 || !track.some((point) => point.heartRateBpm != null)) return null;

  const zoneCount = boundariesBpm.length + 1;
  const times: ZoneTimesByTerrain = {
    climbs: new Array(zoneCount).fill(0),
    descents: new Array(zoneCount).fill(0),
    other: new Array(zoneCount).fill(0),
  };
  const isWithin = (spans: Span[], timeSec: number) =>
    spans.some((span) => timeSec > span.startSec && timeSec <= span.endSec);
  const terrainAt = (timeSec: number): Terrain => {
    if (isWithin(climbs, timeSec)) return "climbs";
    if (isWithin(descents, timeSec)) return "descents";
    return "other";
  };
  // Each interval between samples is credited to the heart rate read at its end.
  track.forEach((point, index) => {
    if (index === 0 || point.heartRateBpm == null) return;
    const zone = hrZoneIndex(point.heartRateBpm, boundariesBpm);
    times[terrainAt(point.elapsedSec)][zone] += point.elapsedSec - track[index - 1].elapsedSec;
  });
  return times;
}
