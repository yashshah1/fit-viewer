import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { stadiumWaypoints, trackAlong } from "@/lib/compare/testRoutes";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";
import { timeAtDistance } from "./interpolate";
import { fitTrackOval, LAP_M, unwrapTrackDistance } from "./trackOval";

const DEGREES_PER_METRE = 1 / 111_195;

/** Moves each fix up to `metres` in a repeatable pseudo-random direction, like GPS scatter. */
function withScatter(track: TrackPoint[], metres: number): TrackPoint[] {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  return track.map((point) => ({
    ...point,
    lat: point.lat! + 2 * metres * next() * DEGREES_PER_METRE,
    lon: point.lon! + 2 * metres * next() * DEGREES_PER_METRE * 1.5,
  }));
}

function finalTrackDistanceM(track: TrackPoint[]): number {
  const oval = fitTrackOval(track);
  expect(oval).not.toBeNull();
  return unwrapTrackDistance(oval!, track).filter((distanceM) => distanceM != null).at(-1)!;
}

describe("fitTrackOval and unwrapTrackDistance", () => {
  it("measures five laps in lane 1 as 2000 m despite GPS scatter", () => {
    const track = withScatter(trackAlong(stadiumWaypoints(5, { headingRad: 0.6 }), { stepM: 4.5 }), 3);
    expect(finalTrackDistanceM(track)).toBeCloseTo(5 * LAP_M, -1);
  });

  it("credits a runner in lane 3 with lane-1 metres", () => {
    const track = trackAlong(stadiumWaypoints(5, { laneOffsetM: 2.44 }), { stepM: 4.5 });
    expect(track.at(-1)!.distanceM).toBeGreaterThan(5 * 412);
    expect(finalTrackDistanceM(track)).toBeCloseTo(5 * LAP_M, -1);
  });

  it("counts clockwise laps as distance forward", () => {
    const track = trackAlong(stadiumWaypoints(5).reverse(), { stepM: 4.5 });
    expect(finalTrackDistanceM(track)).toBeCloseTo(5 * LAP_M, -1);
  });

  it("uses the watch's distance to count laps run without GPS", () => {
    const track = trackAlong(stadiumWaypoints(5), { stepM: 4.5, watchScale: 1.04 }).map((point) =>
      point.distanceM > 700 && point.distanceM < 1300 ? { ...point, lat: undefined, lon: undefined } : point,
    );
    expect(finalTrackDistanceM(track)).toBeCloseTo(5 * LAP_M, -1);
  });

  it("rejects a road race and a run of fewer than three laps", () => {
    const road = trackAlong([{ x: 0, y: 0 }, { x: 5000, y: 300 }]);
    expect(fitTrackOval(road)).toBeNull();
    expect(fitTrackOval(trackAlong(stadiumWaypoints(2.5), { stepM: 4.5 }))).toBeNull();
  });
});

function parseFixture(fileName: string) {
  const bytes = readFileSync(`fixtures/${fileName}`);
  return parseTrackFile(fileName, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
}

const TWILIGHT = "Twilight5000_2026.fit";

it.skipIf(!existsSync(`fixtures/${TWILIGHT}`))("finds the Twilight 5000's laps from GPS alone", () => {
  const { track } = parseFixture(TWILIGHT);
  const oval = fitTrackOval(track)!;
  const fixes = track.flatMap((point, index) => {
    const trackDistanceM = unwrapTrackDistance(oval, track)[index];
    return trackDistanceM == null ? [] : [{ ...point, distanceM: trackDistanceM }];
  });
  const lapTimesSec = Array.from({ length: 9 }, (_, lap) => timeAtDistance(fixes, (lap + 1) * LAP_M) - timeAtDistance(fixes, lap * LAP_M));

  // GPS starts 222 s in and the watch stops 1106 s in, a little under ten laps later.
  expect(fixes.at(-1)!.distanceM).toBeGreaterThan(3900);
  expect(fixes.at(-1)!.distanceM).toBeLessThan(3970);
  for (const lapSec of lapTimesSec) {
    expect(lapSec).toBeGreaterThan(84);
    expect(lapSec).toBeLessThan(94);
  }
});

const VICTORIA = "Victoria Half 1:28:56 PB.fit";

it.skipIf(!existsSync(`fixtures/${VICTORIA}`))("does not mistake a road half marathon for a track race", () => {
  expect(fitTrackOval(parseFixture(VICTORIA).track)).toBeNull();
});
