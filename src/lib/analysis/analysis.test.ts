import { describe, expect, it } from "vitest";
import type { TrackPoint } from "@/lib/track";
import { analyzeRace, detectRaceType } from "./analyzeRace";
import { extremeWindow } from "./extremeWindow";
import { pathBetween } from "./interpolate";
import { lapSegments } from "./lapSegments";
import { selectionSegment } from "./selection";
import { splitHalves } from "./halves";
import { trackFromPace } from "./testTracks";

const FIVE_MIN_KM = 300;
const FOUR_THIRTY_KM = 270;

describe("extremeWindow", () => {
  it("finds a faster 5k stretch in the middle of a steady race", () => {
    const track = trackFromPace(21000, (d) => (d >= 8000 && d < 13000 ? FOUR_THIRTY_KM : FIVE_MIN_KM));

    const fastest5k = extremeWindow(track, 5000, "fastest")!;

    expect(fastest5k.endSec - fastest5k.startSec).toBeCloseTo(1350, 6);
    expect(fastest5k.startDistanceM).toBeCloseTo(8000, 6);
  });

  it("finds windows that start between samples", () => {
    const track: TrackPoint[] = [
      { distanceM: 0, elapsedSec: 0 },
      { distanceM: 1000, elapsedSec: 300 },
      { distanceM: 2000, elapsedSec: 450 },
      { distanceM: 3000, elapsedSec: 800 },
    ];

    const fastest = extremeWindow(track, 1500, "fastest")!;

    expect(fastest.startDistanceM).toBe(500);
    expect(fastest.endSec - fastest.startSec).toBe(300);
  });

  it("returns null when the race is shorter than the window", () => {
    expect(extremeWindow(trackFromPace(4000, () => FIVE_MIN_KM), 5000, "fastest")).toBeNull();
  });

  it("finds the slowest stretch, including time stopped", () => {
    const steady = trackFromPace(21000, () => FIVE_MIN_KM, 100);
    // A 2-minute stop at km 15, then the rest of the race shifted later.
    const track: TrackPoint[] = steady.flatMap((point) =>
      point.distanceM < 15000
        ? [point]
        : point.distanceM === 15000
          ? [point, { ...point, elapsedSec: point.elapsedSec + 120 }]
          : [{ ...point, elapsedSec: point.elapsedSec + 120 }],
    );

    const slowest5k = extremeWindow(track, 5000, "slowest")!;

    expect(slowest5k.endSec - slowest5k.startSec).toBeCloseTo(1500 + 120, 6);
    expect(slowest5k.startDistanceM).toBeLessThanOrEqual(15000);
    expect(slowest5k.endDistanceM).toBeGreaterThan(15000);
  });
});

describe("splitHalves", () => {
  it("reports a negative split when the second half is faster", () => {
    const track = trackFromPace(20000, (d) => (d < 10000 ? FIVE_MIN_KM : FOUR_THIRTY_KM));

    const { first, second, diffSec } = splitHalves(track);

    expect(first.durationSec).toBeCloseTo(3000, 6);
    expect(second.durationSec).toBeCloseTo(2700, 6);
    expect(diffSec).toBeCloseTo(-300, 6);
  });
});

describe("analyzeRace", () => {
  it("detects the race type from watch distance", () => {
    expect(detectRaceType(trackFromPace(5080, () => FIVE_MIN_KM, 100))).toBe("5k");
    expect(detectRaceType(trackFromPace(10150, () => FIVE_MIN_KM, 100))).toBe("10k");
    expect(detectRaceType(trackFromPace(21300, () => FIVE_MIN_KM, 100))).toBe("half");
    expect(detectRaceType(trackFromPace(42600, () => FIVE_MIN_KM, 100))).toBe("full");
  });

  it("detects a trail race from how much it climbs per km", () => {
    // 10 km of repeated 250 m hills: 25 m of climbing per km.
    const hilly = trackFromPace(10000, () => FIVE_MIN_KM, 100).map((point) => ({
      ...point,
      altitudeM: 125 - 125 * Math.cos((point.distanceM / 1000) * Math.PI),
    }));
    expect(detectRaceType(hilly)).toBe("trail");
  });

  it("only shows windows well short of the race distance", () => {
    const tenK = analyzeRace(trackFromPace(10100, () => FIVE_MIN_KM), "10k", "watch");
    expect(tenK.segments.filter((s) => s.group === "fastest").map((s) => s.id)).toEqual(["fastest-1k", "fastest-5k"]);
  });

  it("skips road splits for trail races but still totals the climbing", () => {
    const trail = analyzeRace(
      trackFromPace(10000, () => FIVE_MIN_KM, 100).map((point) => ({ ...point, altitudeM: point.distanceM / 20 })),
      "trail",
      "official",
    );
    expect(trail.segments).toEqual([]);
    expect(trail.halves).toBeNull();
    expect(trail.ascentM).toBeCloseTo(500, 0);
    expect(trail.totalDistanceM).toBe(10000);
  });

  it("adds a fastest and slowest half only for a full marathon", () => {
    const half = analyzeRace(trackFromPace(21100, () => FIVE_MIN_KM), "half", "watch");
    const full = analyzeRace(trackFromPace(42200, () => FIVE_MIN_KM), "full", "watch");

    expect(half.segments.map((s) => s.id)).toEqual([
      "fastest-1k",
      "fastest-5k",
      "fastest-10k",
      "fastest-15k",
      "slowest-1k",
      "slowest-5k",
      "slowest-10k",
      "slowest-15k",
      "firstHalf",
      "secondHalf",
    ]);
    expect(full.segments.map((s) => s.id)).toEqual(expect.arrayContaining(["fastest-half", "slowest-half"]));
  });

  it("scales distances to the official race distance without changing times", () => {
    const track = trackFromPace(21300, () => FIVE_MIN_KM);

    const watch = analyzeRace(track, "half", "watch");
    const official = analyzeRace(track, "half", "official");

    expect(official.totalDistanceM).toBeCloseTo(21097.5, 6);
    expect(official.halves!.first.endDistanceM).toBeCloseTo(21097.5 / 2, 6);
    expect(official.totalSec).toBeCloseTo(watch.totalSec, 6);
    expect(official.segments[0].durationSec).toBeGreaterThan(watch.segments[0].durationSec);
  });

  it("ignores time standing still before the start and after the finish", () => {
    const running = trackFromPace(21100, () => FIVE_MIN_KM, 100);
    const finish = running[running.length - 1];
    const track: TrackPoint[] = [
      { elapsedSec: 0, distanceM: 0 },
      ...running.map((point) => ({ ...point, elapsedSec: point.elapsedSec + 600 })),
      { elapsedSec: finish.elapsedSec + 900, distanceM: finish.distanceM },
    ];

    const analysis = analyzeRace(track, "half", "watch");

    expect(analysis.totalSec).toBeCloseTo(finish.elapsedSec, 6);
    expect(analysis.halves!.first.startSec).toBe(600);
  });
});

describe("pathBetween", () => {
  const track: TrackPoint[] = [
    { distanceM: 0, elapsedSec: 0, lat: 0, lon: 0 },
    { distanceM: 100, elapsedSec: 30, lat: 0, lon: 1 },
    { distanceM: 200, elapsedSec: 60, lat: 0, lon: 2 },
    { distanceM: 300, elapsedSec: 90, lat: 0, lon: 3 },
  ];

  it("interpolates both ends and keeps the points in between", () => {
    expect(pathBetween(track, 50, 250)).toEqual([
      [0, 0.5],
      [0, 1],
      [0, 2],
      [0, 2.5],
    ]);
  });

  it("covers the whole course from start to finish", () => {
    expect(pathBetween(track, 0, 300)).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ]);
  });
});

describe("lapSegments", () => {
  it("maps lap times to course distance and clips them to the analysed track", () => {
    const track = trackFromPace(3000, () => 300);

    const laps = lapSegments(track, [
      { startSec: -60, endSec: 300 },
      { startSec: 300, endSec: 600 },
      { startSec: 600, endSec: 2000 },
    ]);

    expect(laps.map((lap) => [lap.label, lap.startDistanceM, Math.round(lap.endDistanceM)])).toEqual([
      ["Lap 1", 0, 1000],
      ["Lap 2", 1000, 2000],
      ["Lap 3", 2000, 3000],
    ]);
  });
});

describe("selectionSegment", () => {
  it("times any picked stretch of the course", () => {
    const track = trackFromPace(5000, (d) => (d < 2000 ? 300 : 240));

    const selection = selectionSegment(track, { startDistanceM: 1500, endDistanceM: 2500 }, null);

    expect(selection.durationSec).toBeCloseTo(150 + 120, 6);
    expect(selection.group).toBe("selection");
  });
});

describe("track race highlights", () => {
  // 200 m at 3:20/km, then 12 laps alternating 88 s and 92 s.
  const track = trackFromPace(5000, (d) => (d < 200 ? 200 : Math.floor((d - 200) / 400) % 2 === 0 ? 220 : 230), 5);
  // Official mode, though without GPS it falls back to the watch's distance stretched to 5000 m.
  const analysis = analyzeRace(track, "track-5000", "official");

  it("finds the fastest and slowest 400, 1k and mile, and the last lap", () => {
    const ids = analysis.segments.map((segment) => segment.id);
    expect(ids).toEqual(expect.arrayContaining(["fastest-400", "slowest-400", "fastest-1k", "fastest-mile", "last-400"]));
    expect(ids).not.toContain("fastest-5k");
    expect(analysis.segments.find((segment) => segment.id === "last-400")!.durationSec).toBeCloseTo(92, 6);
  });

  it("measures how evenly the full laps were run, leaving out the opening 200 m", () => {
    expect(analysis.lapSpread!.fastest.durationSec).toBeCloseTo(88, 6);
    expect(analysis.lapSpread!.slowest.durationSec).toBeCloseTo(92, 6);
    expect(analysis.lapSpread!.stdDevSec).toBeCloseTo(2, 6);
  });

  it("leaves road races, and track races on watch distance, without a lap spread", () => {
    expect(analyzeRace(trackFromPace(5000, () => 220), "5k", "official").lapSpread).toBeNull();
    expect(analyzeRace(track, "track-5000", "watch").lapSpread).toBeNull();
  });
});

describe("hills on trail and road races", () => {
  /** Down 750 m at 15%, with flat ground either side. */
  const steepDescent = trackFromPace(10000, () => 360).map((point) => ({
    ...point,
    altitudeM: 750 - 0.15 * Math.min(5000, Math.max(0, point.distanceM - 2500)),
  }));
  const kmDownhill = (raceType: "trail" | "10k") => analyzeRace(steepDescent, raceType, "watch").splits[4];

  it("counts a steep trail descent as harder than flat ground, and a road one by energy cost", () => {
    expect(kmDownhill("trail").gapPaceSecPerKm!).toBeLessThan(360);
    expect(kmDownhill("10k").gapPaceSecPerKm!).toBeGreaterThan(500);
  });

  it("still shares calories by energy, so a descent burns fewer than the flat", () => {
    const { splits } = analyzeRace(steepDescent, "trail", "watch", "km", [], 700);
    expect(splits[4].caloriesKcal!).toBeLessThan(splits[0].caloriesKcal! * 0.7);
  });
});
