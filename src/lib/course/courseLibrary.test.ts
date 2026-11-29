import { describe, expect, it } from "vitest";
import type { TrackPoint } from "@/lib/track";
import { courseLibraryListings, matchLibraryCourse } from "./courseLibrary";
import type { LibraryCourse } from "./library";

const BOSTON: LibraryCourse = {
  id: "boston",
  name: "Boston Marathon",
  city: "Boston",
  officialDistanceM: 42195,
  courseYear: 2026,
  start: { lat: 42.229777, lon: -71.518205 },
  finish: { lat: 42.349751, lon: -71.078616 },
  lengthM: 42416,
  attribution: "© OpenStreetMap contributors, ODbL",
};

/** Only the first and last fixes and the watch's total matter to the match. */
function run(start: { lat: number; lon: number }, finish: { lat: number; lon: number }, distanceM: number): TrackPoint[] {
  return [
    { elapsedSec: 0, distanceM: 0, ...start },
    { elapsedSec: 10800, distanceM, ...finish },
  ];
}

describe("matchLibraryCourse", () => {
  it("finds the course a race started and finished on", () => {
    // About 300 m back in the corrals and 200 m past the finish, with 1.5% of GPS distance added.
    const marathon = run({ lat: 42.2287, lon: -71.5215 }, { lat: 42.3508, lon: -71.0768 }, 42830);
    expect(matchLibraryCourse(marathon, [BOSTON])).toBe(BOSTON);
  });

  it("ignores a shorter race between the same start and finish", () => {
    const half = run(BOSTON.start, BOSTON.finish, 21100);
    expect(matchLibraryCourse(half, [BOSTON])).toBeNull();
  });

  it("ignores a race that started elsewhere", () => {
    const elsewhere = run({ lat: 42.3, lon: -71.4 }, BOSTON.finish, 42195);
    expect(matchLibraryCourse(elsewhere, [BOSTON])).toBeNull();
  });

  it("ignores a race without GPS", () => {
    expect(matchLibraryCourse([{ elapsedSec: 0, distanceM: 0 }, { elapsedSec: 1, distanceM: 42195 }], [BOSTON])).toBeNull();
  });
});

describe("courseLibraryListings", () => {
  it("points each course at its committed GPX file", () => {
    for (const listing of courseLibraryListings()) expect(listing.gpxUrl).toBe(`/courses/${listing.id}.gpx`);
  });
});
