import { describe, expect, it } from "vitest";
import { trackAlong } from "@/lib/compare/testRoutes";
import { routePath } from "./interpolate";

describe("routePath", () => {
  const track = trackAlong([{ x: 0, y: 0 }, { x: 1000, y: 0 }], { stepM: 1 });

  it("keeps a point every few metres, and both ends", () => {
    const path = routePath(track);

    expect(path).toHaveLength(201);
    expect(path[0]).toEqual([track[0].lat, track[0].lon]);
    expect(path.at(-1)).toEqual([track.at(-1)!.lat, track.at(-1)!.lon]);
  });

  it("skips samples without GPS", () => {
    const patchy = track.map((point) => (point.distanceM > 300 && point.distanceM < 600 ? { ...point, lat: undefined, lon: undefined } : point));

    expect(routePath(patchy).every(([lat, lon]) => lat != null && lon != null)).toBe(true);
    expect(routePath(patchy).length).toBeLessThan(160);
  });
});
