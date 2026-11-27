import { describe, expect, it } from "vitest";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import { alignToCourse, courseDelta } from "./courseDelta";
import { trackAlong } from "./testRoutes";

const STRAIGHT = [
  { x: 0, y: 0 },
  { x: 2000, y: 0 },
];

describe("courseDelta", () => {
  it("measures the gap by course position, ignoring the other watch's distance error", () => {
    const reference = trackAlong(STRAIGHT, { secPerKm: 250 });
    const other = trackAlong(STRAIGHT, { secPerKm: 240, stepM: 5, watchScale: 1.02 });

    const delta = courseDelta(reference, other, 500);

    // 10 s/km faster: 5 s ahead every 500 m.
    expect(delta.map(({ positionM }) => positionM)).toEqual([0, 500, 1000, 1500, 2000]);
    delta.forEach(({ positionM, deltaSec }) => expect(deltaSec).toBeCloseTo(-positionM / 100, 6));
  });

  it("times each race from its own start, a few metres apart", () => {
    const reference = trackAlong(STRAIGHT);
    const startedBehind = trackAlong([{ x: -12, y: 0 }, ...STRAIGHT.slice(1)]);

    const [start, ...rest] = courseDelta(reference, startedBehind, 500);

    expect(start).toEqual({ positionM: 0, deltaSec: 0 });
    // 12 m further to run at 4:00/km.
    rest.forEach(({ deltaSec }) => expect(deltaSec).toBeCloseTo(2.88, 1));
  });

  it("leaves out the stretch of course a detour skipped", () => {
    const reference = trackAlong(STRAIGHT);
    const other = trackAlong([
      { x: 0, y: 0 },
      { x: 800, y: 0 },
      { x: 800, y: 300 },
      { x: 1200, y: 300 },
      { x: 1200, y: 0 },
      { x: 2000, y: 0 },
    ]);

    const positionsM = courseDelta(reference, other, 100).map(({ positionM }) => positionM);

    expect(positionsM).toContain(800);
    expect(positionsM.filter((positionM) => positionM > 800 && positionM < 1200)).toEqual([]);
    expect(positionsM).toContain(1200);
  });

  it("stops where the other race stopped", () => {
    const reference = trackAlong(STRAIGHT);
    const dnf = trackAlong([STRAIGHT[0], { x: 1200, y: 0 }]);

    const lastPositionM = courseDelta(reference, dnf, 100).at(-1)!.positionM;

    expect(lastPositionM).toBe(1200);
  });
});

describe("alignToCourse", () => {
  it("lets the interpolate helpers read the other race's time at a course position", () => {
    const reference = trackAlong(STRAIGHT);
    const other = trackAlong(STRAIGHT, { secPerKm: 300, watchScale: 0.97 });

    expect(timeAtDistance(alignToCourse(reference, other), 1000)).toBeCloseTo(300, 6);
  });
});
