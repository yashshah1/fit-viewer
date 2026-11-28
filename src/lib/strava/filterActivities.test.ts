import { describe, expect, it } from "vitest";
import { filterActivities } from "./filterActivities";
import type { ActivitySummary } from "./types";

function activity(id: number, overrides: Partial<ActivitySummary>): ActivitySummary {
  return {
    id,
    name: `Activity ${id}`,
    sportType: "Run",
    startDateLocal: "2026-05-03T07:00:00Z",
    distanceM: 10_000,
    movingSec: 3000,
    elapsedSec: 3000,
    elevationGainM: 50,
    isRace: false,
    start: null,
    ...overrides,
  };
}

const morningRun = activity(1, { name: "Morning Run" });
const halfMarathon = activity(2, { name: "Berlin Half Marathon", distanceM: 21_100, movingSec: 5300, elapsedSec: 5400, isRace: true });
const trailRace = activity(3, { name: "Lakes trail race", sportType: "TrailRun", distanceM: 30_000, elapsedSec: 14_000, isRace: true });
const commute = activity(4, { name: "Morning Ride", sportType: "Ride", distanceM: 12_000, elapsedSec: 2400 });
const all = [morningRun, halfMarathon, trailRace, commute];

const ids = (summaries: ActivitySummary[]) => summaries.map((summary) => summary.id);

describe("filterActivities", () => {
  it("keeps everything, in order, when no filter is set", () => {
    expect(filterActivities(all, {})).toEqual(all);
  });

  it("matches every name word, ignoring case and word order", () => {
    expect(ids(filterActivities(all, { name: "morning" }))).toEqual([1, 4]);
    expect(ids(filterActivities(all, { name: "  MARATHON   berlin " }))).toEqual([2]);
    expect(ids(filterActivities(all, { name: "morning marathon" }))).toEqual([]);
  });

  it("keeps the listed sport types, treating an empty list as all", () => {
    expect(ids(filterActivities(all, { sportTypes: ["Run", "TrailRun"] }))).toEqual([1, 2, 3]);
    expect(ids(filterActivities(all, { sportTypes: ["Ride"] }))).toEqual([4]);
    expect(ids(filterActivities(all, { sportTypes: [] }))).toEqual([1, 2, 3, 4]);
  });

  it("includes both ends of the distance range", () => {
    expect(ids(filterActivities(all, { minDistanceM: 12_000 }))).toEqual([2, 3, 4]);
    expect(ids(filterActivities(all, { maxDistanceM: 12_000 }))).toEqual([1, 4]);
    expect(ids(filterActivities(all, { minDistanceM: 21_100, maxDistanceM: 21_100 }))).toEqual([2]);
  });

  it("filters duration on elapsed time, including both ends", () => {
    // Moving time 5300 s would fall under the maximum; elapsed 5400 s sits on it.
    expect(ids(filterActivities(all, { minDurationSec: 5400 }))).toEqual([2, 3]);
    expect(ids(filterActivities(all, { maxDurationSec: 5399 }))).toEqual([1, 4]);
    expect(ids(filterActivities(all, { minDurationSec: 3000, maxDurationSec: 5400 }))).toEqual([1, 2]);
  });

  it("keeps only races when asked", () => {
    expect(ids(filterActivities(all, { racesOnly: true }))).toEqual([2, 3]);
    expect(ids(filterActivities(all, { racesOnly: false }))).toEqual([1, 2, 3, 4]);
  });

  it("ignores the date bounds, which the server applies", () => {
    expect(ids(filterActivities(all, { after: 2_000_000_000, before: 0 }))).toEqual([1, 2, 3, 4]);
  });

  it("requires every filter to match at once", () => {
    const filters = { name: "race", sportTypes: ["Run", "TrailRun"], minDistanceM: 20_000, maxDurationSec: 6000, racesOnly: true };
    expect(ids(filterActivities([...all, activity(5, { name: "Race recce", distanceM: 21_000, elapsedSec: 5000 })], filters))).toEqual([]);
    expect(ids(filterActivities(all, { ...filters, name: "half" }))).toEqual([2]);
    expect(ids(filterActivities(all, { ...filters, maxDurationSec: undefined }))).toEqual([3]);
  });
});
