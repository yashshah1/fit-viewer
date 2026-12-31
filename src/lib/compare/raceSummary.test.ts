import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { trackFromPace } from "@/lib/analysis/testTracks";
import type { LoadedRace } from "@/lib/loadedRace";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";
import { courseMates, distanceGroups, raceSummary } from "./raceSummary";
import { toLatLon } from "./testRoutes";

function race(name: string, distanceM: number, { secPerKm = 300, year = 2026, eastM = 0 } = {}): LoadedRace {
  const track: TrackPoint[] = trackFromPace(distanceM, () => secPerKm, 100).map((point) => ({
    ...point,
    ...toLatLon({ x: eastM + point.distanceM, y: 0 }),
    altitudeM: 10,
    heartRateBpm: 150,
  }));
  return { name, track, startMs: Date.UTC(year, 4, 3), laps: [], gaitSpans: [], hrZoneBoundariesBpm: [] };
}

describe("raceSummary", () => {
  it("measures a race the watch read long over its official distance", () => {
    // A marathon read as 45 km at 4:41 /km: really 5:00 /km over 42.195 km.
    const chicago = race("Chicago", 45_000, { secPerKm: (300 * 42_195) / 45_000 });

    expect(raceSummary(chicago, "official")).toMatchObject({ raceType: "full", isOfficialDistance: true, distanceM: 42_195 });
    expect(raceSummary(chicago, "official").paceSecPerKm).toBeCloseTo(300, 3);
    expect(raceSummary(chicago, "watch").paceSecPerKm).toBeCloseTo(281.3, 1);
  });

  it("leaves a run that isn't a race distance at its own length", () => {
    expect(raceSummary(race("Loop", 8200), "official")).toMatchObject({ isOfficialDistance: false, distanceM: 8200 });
  });

  it("gives flat metres per heartbeat", () => {
    // 5:00 /km is 200 m a minute, over 150 beats.
    expect(raceSummary(race("Half", 21_100), "watch").metresPerBeat).toBeCloseTo(200 / 150, 2);
  });

  it("works each race out once", () => {
    const half = race("Half", 21_100);

    expect(raceSummary(half, "official")).toBe(raceSummary(half, "official"));
  });
});

describe("distanceGroups", () => {
  const summaries = [
    race("Half 2024", 21_300, { year: 2024 }),
    race("Marathon", 42_600),
    race("Half 2026", 21_100, { year: 2026 }),
    race("Loop", 8200),
    race("Longer loop", 8900),
    race("Half 2025", 21_400, { year: 2025 }),
  ].map((each) => raceSummary(each, "official"));
  const groups = distanceGroups(summaries);

  it("puts races of one distance together, newest first, the biggest group leading", () => {
    expect(groups[0].summaries.map((summary) => summary.race.name)).toEqual(["Half 2026", "Half 2025", "Half 2024"]);
    expect(groups[0].raceType).toBe("half");
  });

  it("keeps runs more than 5% apart in groups of their own", () => {
    expect(groups.map((group) => group.summaries.length)).toEqual([3, 1, 1, 1]);
    expect(groups.find((group) => group.distanceM === 8200)!.raceType).toBeUndefined();
  });

  it("keeps a trail race apart from a road race of the same length", () => {
    const road = summaries[0];
    const trail = { ...road, raceType: "trail" as const, isOfficialDistance: false };

    expect(distanceGroups([road, trail]).map((group) => group.kind).sort()).toEqual(["race", "trail"]);
  });
});

describe("courseMates", () => {
  it("finds the races in the group that started in the same place", () => {
    const [here, corral, elsewhere] = [0, 400, 5000].map((eastM) => raceSummary(race(`From ${eastM}`, 21_100, { eastM }), "official"));
    const [group] = distanceGroups([here, corral, elsewhere]);

    expect(courseMates(here, group)).toEqual([corral]);
    expect(courseMates(elsewhere, group)).toEqual([]);
  });
});

const CHICAGO = ["Alb Chicago 2:55.fit", "Alb Chicago 3:30.fit", "Chicago Marathon 2026 - Amir.fit"];

it.skipIf(!CHICAGO.every((fileName) => existsSync(`fixtures/${fileName}`)))("groups three Chicago Marathons the watches measured 42.7 to 45.0 km", () => {
  const races = CHICAGO.map((fileName) => {
    const bytes = readFileSync(`fixtures/${fileName}`);
    return { ...parseTrackFile(fileName, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer), name: fileName };
  });
  const [group, ...others] = distanceGroups(races.map((each) => raceSummary(each, "official")));

  expect(others).toEqual([]);
  expect(group).toMatchObject({ raceType: "full", summaries: expect.arrayContaining([expect.objectContaining({ distanceM: 42_195 })]) });
  expect(courseMates(group.summaries[0], group)).toHaveLength(2);
});
