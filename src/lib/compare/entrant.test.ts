import { describe, expect, it } from "vitest";
import type { CourseRoute } from "@/lib/course/parseCourseGpx";
import type { LoadedRace } from "@/lib/loadedRace";
import type { TrackPoint } from "@/lib/track";
import {
  buildGhostComparison,
  buildRaceComparison,
  buildSharedRaceComparison,
  compareEntrant,
  comparisonTotals,
  entrantRace,
  matchRoutes,
  raceEntrant,
  referenceCrop,
  withCropNote,
  type SharedRouteMode,
} from "./entrant";
import { trackAlong, type RoutePoint } from "./testRoutes";

/** An L-shaped 10 km course: 6 km east, then 4 km north. */
const L_COURSE: RoutePoint[] = [
  { x: 0, y: 0 },
  { x: 6000, y: 0 },
  { x: 6000, y: 4000 },
];
const ELSEWHERE: RoutePoint[] = [
  { x: 0, y: 20_000 },
  { x: 10_000, y: 20_000 },
];
const names = { name: "Other", label: "Other", referenceLabel: "This" };
const reference = trackAlong(L_COURSE, { secPerKm: 240 });

function raceAlong(waypoints: RoutePoint[], options?: Parameters<typeof trackAlong>[1]): LoadedRace {
  return { name: "Other", track: trackAlong(waypoints, options), startMs: 0, laps: [], gaitSpans: [], hrZoneBoundariesBpm: [] };
}

function courseAlong(name: string, waypoints: RoutePoint[]): CourseRoute {
  return { name, points: trackAlong(waypoints).map((point) => ({ ...point, elapsedSec: 0 })) };
}

const finishGapSec = ({ delta }: { delta: { deltaSec: number }[] }) => delta[delta.length - 1].deltaSec;

describe("matchRoutes", () => {
  it("compares the same course, or an unrelated one, without asking", () => {
    expect(matchRoutes(reference, trackAlong(L_COURSE)).kind).toBe("direct");
    expect(matchRoutes(reference, trackAlong(ELSEWHERE)).kind).toBe("direct");
  });

  it("asks about the same course run the other way round", () => {
    expect(matchRoutes(reference, trackAlong(L_COURSE.toReversed())).kind).toBe("reverse");
  });

  it("asks about a race along part of the course, and says which part", () => {
    const match = matchRoutes(reference, trackAlong([{ x: 2000, y: 0 }, { x: 6000, y: 0 }]));

    expect(match.kind).toBe("shared");
    if (match.kind !== "shared") return;
    expect(match.route.shared.reference.startDistanceM).toBeCloseTo(2000, -2);
    expect(match.route.shared.reference.endDistanceM).toBeCloseTo(6000, -2);
  });
});

describe("buildRaceComparison", () => {
  it("lines up a race on the same course by GPS, whatever its watch measured", () => {
    const comparison = buildRaceComparison(reference, raceAlong(L_COURSE, { secPerKm: 250, watchScale: 1.02 }), names, null, false, null);

    expect(comparison.alignment).toBe("course");
    expect(finishGapSec(comparison)).toBeCloseTo(100, 0);
  });

  it("measures both along the open race's course when the other race fits it", () => {
    const comparison = buildRaceComparison(reference, raceAlong(L_COURSE, { secPerKm: 250 }), names, courseAlong("L course", L_COURSE), false, null);

    expect(comparison.note).toBe("Both measured along L course");
    expect(finishGapSec(comparison)).toBeCloseTo(100, 0);
  });

  it("says so when the other race doesn't fit the open race's course", () => {
    const comparison = buildRaceComparison(reference, raceAlong(ELSEWHERE), names, courseAlong("L course", L_COURSE), false, null);

    expect(comparison.note).toMatch(/^Other doesn't fit L course\. Different courses/);
  });

  it("measures a race elsewhere along a course of its own", () => {
    const race = raceAlong(ELSEWHERE);
    const comparison = buildRaceComparison(reference, race, names, null, false, { courseName: "Elsewhere", track: race.track });

    expect(comparison.note).toMatch(/^Other measured along Elsewhere\. /);
    expect(comparison.isSameCourse).toBe(false);
  });

  it("plays a reversed race backwards so it lines up by GPS", () => {
    const comparison = buildRaceComparison(reference, raceAlong(L_COURSE.toReversed(), { secPerKm: 250 }), names, null, true, null);

    expect(comparison.alignment).toBe("course");
    expect(comparison.name).toBe("Other (reversed)");
    expect(finishGapSec(comparison)).toBeCloseTo(100, 0);
  });
});

describe("an entrant sharing part of the route", () => {
  // It starts 2 km in and carries on past where the open race turns north.
  const partial = raceAlong([{ x: 2000, y: 0 }, { x: 9000, y: 0 }], { secPerKm: 250 });
  const match = matchRoutes(reference, partial.track);
  if (match.kind !== "shared") throw new Error("expected a shared stretch");
  const entrantIn = (mode: SharedRouteMode) => raceEntrant(partial, "--chart-series-2", { shared: { route: match.route, mode } });
  const openRace = { ...raceAlong(L_COURSE), name: "This" };
  const compareIn = (mode: SharedRouteMode) =>
    compareEntrant({ race: openRace, analysis: { measuredTrack: reference, profile: null }, course: null }, entrantIn(mode));

  it("crops both races only while the user wants them cropped", () => {
    expect(referenceCrop([entrantIn("crop")])).toEqual(match.route.reference);
    expect(referenceCrop([entrantIn("shared")])).toBeNull();
    expect(entrantRace(entrantIn("crop")).race.track.at(-1)!.distanceM).toBeCloseTo(4000, -2);
    expect(entrantRace(entrantIn("shared")).race).toBe(partial);
  });

  it("compares just the shared stretch, or the two as different courses", () => {
    expect(compareIn("shared").sharedRange).toBeDefined();
    expect(compareIn("separate").sharedRange).toBeUndefined();
    expect(compareIn("separate").isSameCourse).toBe(false);
  });

  it("works out an entrant's race once", () => {
    const entrant = entrantIn("crop");

    expect(entrantRace(entrant)).toBe(entrantRace(entrant));
  });
});

describe("comparisonTotals", () => {
  const totalSec = 2400;

  it("gives each race's finish time over the whole course", () => {
    const comparison = buildRaceComparison(reference, raceAlong(L_COURSE, { secPerKm: 250 }), names, null, false, null);
    const totals = comparisonTotals(comparison, reference, totalSec, "km")!;

    expect(totals.referenceSec).toBe(totalSec);
    expect(totals.otherSec).toBeCloseTo(2500, 0);
    expect(totals.scope).toBe("overall");
  });

  it("times both over just the stretch they shared", () => {
    const race = raceAlong([{ x: 2000, y: 0 }, { x: 6000, y: 0 }], { secPerKm: 250 });
    const shared = { reference: { startDistanceM: 2000, endDistanceM: 6000 }, comparison: { startDistanceM: 0, endDistanceM: 4000 } };
    const comparison = buildSharedRaceComparison(reference, reference, race, names, shared, null);
    const totals = comparisonTotals(comparison, reference, totalSec, "km")!;

    expect(totals.referenceSec).toBeCloseTo(960, 0);
    expect(totals.otherSec).toBeCloseTo(1000, 0);
    expect(totals.scope).toBe("over the shared 4.00 km");
  });

  it("has nothing to total when the races never lined up", () => {
    const noOverlap: TrackPoint[] = [];
    const comparison = { ...buildRaceComparison(reference, raceAlong(L_COURSE), names, null, false, null), aligned: noOverlap, delta: [] };

    expect(comparisonTotals(comparison, reference, totalSec, "km")).toBeNull();
  });
});

describe("notes", () => {
  it("puts the crop ahead of how the races were lined up", () => {
    const comparison = buildRaceComparison(reference, raceAlong(L_COURSE), names, null, false, null);

    expect(withCropNote(comparison).note).toBe("Cropped to the stretch both races ran. Same course: lined up by GPS position");
  });

  it("names a ghost by its target and pacing", () => {
    const comparison = buildGhostComparison(reference, { targetSec: 2340, strategy: "even-pace", negativeSplitSec: 60 }, null);

    expect(comparison.name).toBe("Ghost 39:00 (even pace)");
    expect(finishGapSec(comparison)).toBeCloseTo(-60, 0);
  });
});
