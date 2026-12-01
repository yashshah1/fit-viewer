import { describe, expect, it } from "vitest";
import { isSameCourse, isSameCourseBothWays, projectOntoCourse } from "./projectOntoCourse";
import { toLatLon, trackAlong } from "./testRoutes";

const STRAIGHT = [
  { x: 0, y: 0 },
  { x: 2000, y: 0 },
];

function isNonDecreasing(positionsM: (number | null)[]): boolean {
  const matched = positionsM.filter((positionM) => positionM != null);
  return matched.every((positionM, index) => index === 0 || positionM >= matched[index - 1]);
}

describe("projectOntoCourse", () => {
  it("places a run beside the course by where it was, not by its watch distance", () => {
    const reference = trackAlong(STRAIGHT);
    const other = trackAlong(
      [
        { x: 0, y: 8 },
        { x: 2000, y: 8 },
      ],
      { stepM: 3, watchScale: 1.02 },
    );

    const positionsM = projectOntoCourse(reference, other);

    other.forEach((point, index) => expect(positionsM[index]).toBeCloseTo(point.distanceM / 1.02, 6));
  });

  it("keeps an out-and-back's outbound leg off a return leg it runs closer to", () => {
    // Out along y = 0 and back along y = 6; the other runner's outbound line (y = 4) is nearer the return lane.
    const reference = trackAlong([
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 6 },
      { x: 0, y: 6 },
    ]);
    const other = trackAlong([
      { x: 0, y: 4 },
      { x: 1000, y: 4 },
      { x: 1000, y: 6 },
      { x: 0, y: 6 },
    ]);

    const positionsM = projectOntoCourse(reference, other);

    other.forEach((point, index) => expect(Math.abs(positionsM[index]! - point.distanceM)).toBeLessThan(5));
  });

  it("leaves a detour off the route as gaps and picks the course up again after it", () => {
    const reference = trackAlong(STRAIGHT);
    const other = trackAlong([
      { x: 0, y: 0 },
      { x: 800, y: 0 },
      { x: 800, y: 300 },
      { x: 1200, y: 300 },
      { x: 1200, y: 0 },
      { x: 2000, y: 0 },
    ]);

    const positionsM = projectOntoCourse(reference, other);
    const offRouteLat = toLatLon({ x: 0, y: 30 }).lat;

    positionsM.forEach((positionM, index) => expect(positionM == null).toBe(other[index].lat > offRouteLat));
    expect(positionsM[positionsM.length - 1]).toBeCloseTo(2000, 0);
  });

  it("never moves backwards along the course, even when GPS jitters back", () => {
    const reference = trackAlong(STRAIGHT);
    const jittery = trackAlong(STRAIGHT, { stepM: 2 }).map((point, index) => ({
      ...point,
      lon: point.lon + (index % 3 === 0 ? -0.00006 : 0),
    }));

    expect(isNonDecreasing(projectOntoCourse(reference, jittery))).toBe(true);
  });

  it("has no position for samples without GPS", () => {
    const reference = trackAlong(STRAIGHT);
    const other = trackAlong(STRAIGHT).map((point, index) =>
      index === 10 ? { elapsedSec: point.elapsedSec, distanceM: point.distanceM } : point,
    );

    const positionsM = projectOntoCourse(reference, other);

    expect(positionsM[10]).toBeNull();
    expect(positionsM[11]).toBeCloseTo(other[11].distanceM, 6);
  });
});

describe("isSameCourse", () => {
  it("accepts a run a few metres to one side of the course", () => {
    const shifted = trackAlong([
      { x: 0, y: 8 },
      { x: 2000, y: 8 },
    ]);
    expect(isSameCourse(trackAlong(STRAIGHT), shifted)).toBe(true);
  });

  it("rejects a run that shares the start but heads another way", () => {
    const north = trackAlong([
      { x: 0, y: 0 },
      { x: 0, y: 2000 },
    ]);
    expect(isSameCourse(trackAlong(STRAIGHT), north)).toBe(false);
  });
});

describe("isSameCourseBothWays", () => {
  it("rejects a run that covers only part of the course, whichever race is the reference", () => {
    const firstHalf = trackAlong([
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ]);
    expect(isSameCourse(trackAlong(STRAIGHT), firstHalf)).toBe(true);
    expect(isSameCourseBothWays(trackAlong(STRAIGHT), firstHalf)).toBe(false);
    expect(isSameCourseBothWays(firstHalf, trackAlong(STRAIGHT))).toBe(false);
  });
});
