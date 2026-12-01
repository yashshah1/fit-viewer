import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace, detectRaceType } from "@/lib/analysis/analyzeRace";
import { gaitTotals } from "@/lib/analysis/gait";
import { distanceAtTime } from "@/lib/analysis/interpolate";
import { zoneTimesByTerrain } from "@/lib/analysis/hrZones";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";

function parseFixture(fileName: string) {
  const bytes = readFileSync(`fixtures/${fileName}`);
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return parseTrackFile(fileName, arrayBuffer);
}

// Race files are personal and not committed, so each check runs only where its file exists.
// Expected values come from this app's own output, checked against each race's
// elapsed time; they guard against regressions rather than prove correctness.
const HALF_MARATHONS = [
  { fileName: "RVM 2025.fit", totalSec: 6083, fastest5kSec: 1395.5, diffSec: 30.8 },
  { fileName: "RVM Half 2026.fit", totalSec: 5342, fastest5kSec: 1222.9, diffSec: -97.5 },
  { fileName: "Victoria Half 1:28:56 PB.fit", totalSec: 5332, fastest5kSec: 1187.7, diffSec: -137.3 },
];

describe("sample half marathons", () => {
  for (const { fileName, totalSec, fastest5kSec, diffSec } of HALF_MARATHONS) {
    it.skipIf(!existsSync(`fixtures/${fileName}`))(`${fileName} matches its known splits`, () => {
      const { track } = parseFixture(fileName);
      const analysis = analyzeRace(track, detectRaceType(track), "watch");

      expect(detectRaceType(track)).toBe("half");
      expect(track.every((point) => point.lat != null && point.lon != null)).toBe(true);
      expect(analysis.totalSec).toBeCloseTo(totalSec, 0);
      expect(analysis.segments.find((s) => s.id === "fastest-5k")!.durationSec).toBeCloseTo(fastest5kSec, 0);
      expect(analysis.halves!.diffSec).toBeCloseTo(diffSec, 0);
    });
  }
});

const VICTORIA = "Victoria Half 1:28:56 PB.fit";

it.skipIf(!existsSync(`fixtures/${VICTORIA}`))("turns the Victoria watch laps into 1 km rows", () => {
  const { track, laps } = parseFixture(VICTORIA);
  const lapRows = analyzeRace(track, "half", "watch", "km", laps).laps;

  expect(laps).toHaveLength(22);
  expect(lapRows.length).toBeGreaterThanOrEqual(21);
  expect(lapRows[1].endDistanceM - lapRows[1].startDistanceM).toBeCloseTo(1000, -1);
});

const SQUAMISH = "Squamish 50k 8-06.fit";

it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("detects the Squamish 50k as a trail race and totals its climbing like Garmin", () => {
  const { track } = parseFixture(SQUAMISH);
  const analysis = analyzeRace(track, detectRaceType(track), "watch");

  expect(detectRaceType(track)).toBe("trail");
  // Garmin's session summary reports 2,371 m up and 2,537 m down.
  expect(Math.abs(analysis.ascentM - 2371)).toBeLessThan(10);
  expect(Math.abs(analysis.descentM - 2537)).toBeLessThan(10);
});

it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("finds the Squamish climbs and descents", () => {
  const { track } = parseFixture(SQUAMISH);
  const { climbs, descents } = analyzeRace(track, "trail", "watch");
  const netChangeM = (segment: (typeof climbs)[number]) => Math.abs(segment.ascentM! - segment.descentM!);
  const biggest = (segments: typeof climbs) => segments.reduce((a, b) => (netChangeM(b) > netChangeM(a) ? b : a));

  expect(climbs).toHaveLength(6);
  expect(descents).toHaveLength(5);
  // Reference values from the research prototype: km 10.33–15.59, +628 m net at 12% in 1:05:17.
  const climb = biggest(climbs);
  expect(climb.label).toBe("Climb 2");
  expect(climb.startDistanceM / 1000).toBeCloseTo(10.33, 1);
  expect(climb.endDistanceM / 1000).toBeCloseTo(15.59, 1);
  expect(Math.abs(netChangeM(climb) - 628)).toBeLessThan(10);
  expect(Math.abs(climb.durationSec - 3917)).toBeLessThan(30);
  expect(Math.abs((netChangeM(climb) / climb.durationSec) * 3600 - 577)).toBeLessThan(10);

  const descent = biggest(descents);
  expect(descent.startDistanceM / 1000).toBeCloseTo(15.77, 1);
  expect(descent.endDistanceM / 1000).toBeCloseTo(23.96, 1);
  expect(Math.abs(netChangeM(descent) - 840)).toBeLessThan(10);
});

it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("finds the Squamish aid-station stops and moving time", () => {
  const { track } = parseFixture(SQUAMISH);
  const analysis = analyzeRace(track, "trail", "watch");

  expect(analysis.stops.map((stop) => stop.label)).toEqual([
    "Stop at km 8.7",
    "Stop at km 19.6",
    "Stop at km 24.5",
    "Stop at km 35.0",
    "Stop at km 42.8",
    "Stop at km 49.3",
  ]);
  // 22:54 of the 8:06 spent standing, counting short pauses too.
  expect(Math.abs(analysis.totalSec - analysis.movingSec - 1374)).toBeLessThan(15);
  expect(Math.abs(analysis.movingSec - 27792)).toBeLessThan(15);
});

it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("totals the watch's run/walk/stand detection like Garmin Connect", () => {
  const { track, gaitSpans } = parseFixture(SQUAMISH);

  // Garmin Connect: run 4:58:03, walk 2:51:31, stand 16:45.
  const totals = gaitTotals(track, gaitSpans)!;
  expect(totals.run).toBeCloseTo(17883, 0);
  expect(totals.hike).toBeCloseTo(10291, 0);
  expect(totals.stand).toBeCloseTo(1005, 0);
});

it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("reproduces Garmin's time in heart-rate zones across all terrain", () => {
  const { track, hrZoneBoundariesBpm } = parseFixture(SQUAMISH);
  const { measuredTrack, climbs, descents } = analyzeRace(track, "trail", "watch");

  const times = zoneTimesByTerrain(measuredTrack, hrZoneBoundariesBpm, climbs, descents)!;
  const allTerrain = times.other.map((seconds, zone) => seconds + times.climbs[zone] + times.descents[zone]);

  expect(hrZoneBoundariesBpm).toEqual([118, 146, 162, 172, 182, 200]);
  // Garmin's session time in zone, from below Z1 to above max.
  const garminSec = [88.9, 2445.0, 13104.2, 12230.9, 1254.9, 44.0, 0];
  allTerrain.forEach((seconds, zone) => expect(Math.abs(seconds - garminSec[zone])).toBeLessThan(5));
});

const TWILIGHT = "Twilight5000_2026.fit";

it.skipIf(!existsSync(`fixtures/${TWILIGHT}`))("ends the Twilight 5000 when the watch was stopped, not at the stray restart", () => {
  const { track, laps } = parseFixture(TWILIGHT);
  const analysis = analyzeRace(track, detectRaceType(track), "watch", "km", laps);

  // The timer stops 1106 s after the start and restarts 528 s later for another 7 s.
  expect(analysis.totalSec).toBeLessThan(1110);
  expect(analysis.laps.at(-1)!.durationSec).toBeLessThan(210);
});

it.skipIf(!existsSync(`fixtures/${TWILIGHT}`))("measures the Twilight 5000 in track laps", () => {
  const { track } = parseFixture(TWILIGHT);
  const analysis = analyzeRace(track, detectRaceType(track), "official");
  const measured = analysis.measuredTrack;

  expect(detectRaceType(track)).toBe("track-5000");
  expect(measured[0].distanceM).toBe(0);
  expect(measured.at(-1)!.distanceM).toBe(5000);
  expect(measured.every((point, index) => index === 0 || point.distanceM >= measured[index - 1].distanceM)).toBe(true);
  // GPS arrives 222 s in, a little over 1000 m into the race; before that the run is placed on the track.
  const atFirstFixM = distanceAtTime(measured, 222);
  expect(atFirstFixM).toBeGreaterThan(1030);
  expect(atFirstFixM).toBeLessThan(1100);
  expect(measured.every((point) => point.lat != null)).toBe(true);
});

it.skipIf(!existsSync(`fixtures/${VICTORIA}`))("keeps the Victoria half a road race", () => {
  expect(detectRaceType(parseFixture(VICTORIA).track)).toBe("half");
});

const BEER_MILES = [
  { fileName: "beer miles/beer_mile_2026_Albert.fit", totalSec: 614, drinkingSec: 203 },
  { fileName: "beer miles/Beer_Mile_Beer_Edition.fit", totalSec: 774, drinkingSec: 356 },
  // No GPS, and the watch records nothing while standing, so each beer is a gap between samples.
  { fileName: "beer miles/Fraser_St_Beer_Mile.fit", totalSec: 709, drinkingSec: 333 },
];

describe("sample beer miles", () => {
  for (const { fileName, totalSec, drinkingSec } of BEER_MILES) {
    it.skipIf(!existsSync(`fixtures/${fileName}`))(`${fileName} splits into four beers and four quarter-mile laps`, () => {
      const { track } = parseFixture(fileName);
      const { beerMile, totalSec: analysedSec } = analyzeRace(track, detectRaceType(track), "official");

      expect(detectRaceType(track)).toBe("beer-mile");
      expect(analysedSec).toBeCloseTo(totalSec, 0);
      expect(beerMile!.drinkingSec).toBeCloseTo(drinkingSec, 0);
      expect(beerMile!.legs.map((leg) => leg.beerMileLeg)).toEqual(["beer", "lap", "beer", "lap", "beer", "lap", "beer", "lap"]);
      for (const lap of beerMile!.legs.filter((leg) => leg.beerMileLeg === "lap")) {
        expect(lap.endDistanceM - lap.startDistanceM).toBeCloseTo(402.336, 3);
      }
    });
  }
});
