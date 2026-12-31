import { describe, expect, it } from "vitest";
import { trackFromPace, trackFromStretches } from "@/lib/analysis/testTracks";
import type { TrackPoint } from "@/lib/track";
import { blendSamples, chartSamples, clockSamples, raceClockTimes, smoothSamples, type ChartSample } from "./chartSamples";
import { dateTicks, niceTicks, durationTicks, robustExtent } from "./scale";

describe("chartSamples", () => {
  it("puts samples on an even distance grid with windowed pace", () => {
    const track = trackFromPace(1000, (d) => (d < 500 ? 300 : 240), 10);

    const samples = chartSamples(track, 50, 200);

    expect(samples.map((s) => s.distanceM)).toEqual(Array.from({ length: 21 }, (_, i) => i * 50));
    expect(samples[2].paceSecPerKm).toBeCloseTo(300, 6);
    expect(samples[18].paceSecPerKm).toBeCloseTo(240, 6);
    expect(samples[10].paceSecPerKm).toBeCloseTo(270, 6);
  });

  it("averages sensor readings within each step and leaves missing sensors empty", () => {
    const track: TrackPoint[] = [
      { distanceM: 0, elapsedSec: 0, heartRateBpm: 140, altitudeM: 10 },
      { distanceM: 20, elapsedSec: 6, heartRateBpm: 150, altitudeM: 12 },
      { distanceM: 50, elapsedSec: 15, heartRateBpm: 160, altitudeM: 14 },
      { distanceM: 100, elapsedSec: 30, heartRateBpm: 170, altitudeM: 16 },
    ];

    const samples = chartSamples(track, 50, 100);

    expect(samples[0].heartRateBpm).toBe(145);
    expect(samples[1].altitudeM).toBe(14);
    expect(samples[0].powerW).toBeUndefined();
  });
});

describe("clockSamples", () => {
  it("samples a race about as often as the distance grid does", () => {
    // 10 km at 5:00 /km covers 50 m in 15 s.
    const track = trackFromPace(10_000, () => 300);
    const times = raceClockTimes(track);

    expect(times.slice(0, 3)).toEqual([0, 15, 30]);
    expect(times).toHaveLength(chartSamples(track).length);
  });

  // 1 km at 4 m/s, five minutes standing while the GPS drifts, then another 1 km.
  const stopped = trackFromStretches([[250, 4], [300, 0.3], [250, 4]]);
  const samples = clockSamples(stopped, Array.from({ length: 81 }, (_, index) => index * 10));
  const paceAt = (elapsedSec: number) => samples.find((sample) => sample.elapsedSec === elapsedSec)!.paceSecPerKm;

  it("leaves pace blank while standing", () => {
    expect(paceAt(100)).toBeCloseTo(250, 6);
    expect(paceAt(400)).toBeUndefined();
    expect(paceAt(700)).toBeCloseTo(250, 6);
  });

  it("carries on blank until a later finisher is in, without touching the pace before", () => {
    // 1 km in 300 s, against someone who takes 400 s.
    const track = trackFromPace(1000, () => 300).map((point) => ({ ...point, heartRateBpm: 150 }));
    const samples = clockSamples(track, raceClockTimes(track, 400));
    const after = samples.filter((sample) => sample.elapsedSec > 300);

    expect(samples.at(-1)!.elapsedSec).toBeGreaterThanOrEqual(400);
    expect(after.every((sample) => sample.distanceM === 1000 && sample.paceSecPerKm == null && sample.heartRateBpm == null)).toBe(true);
    expect(samples.find((sample) => sample.elapsedSec === 300)!.paceSecPerKm).toBeCloseTo(300, 6);
  });

  it("doesn't let a stop slow the running either side of it", () => {
    // Only the step across the edge of the stop mixes in; averaging over all 50 s would give about 346.
    expect(paceAt(240)).toBeLessThan(280);
    expect(paceAt(560)).toBeLessThan(280);
  });
});

describe("smoothSamples", () => {
  const sample = (paceSecPerKm: number, heartRateBpm?: number): ChartSample => ({
    distanceM: 0,
    elapsedSec: 0,
    paceSecPerKm,
    heartRateBpm,
  });

  it("averages each value with its neighbours, using fewer at the edges", () => {
    const smoothed = smoothSamples([sample(300), sample(240), sample(300), sample(240)], 1);
    expect(smoothed.map((s) => s.paceSecPerKm)).toEqual([270, 280, 260, 270]);
  });

  it("leaves gaps where a sensor had no reading", () => {
    const smoothed = smoothSamples([sample(300, 150), sample(300), sample(300, 160)], 2);
    expect(smoothed.map((s) => s.heartRateBpm)).toEqual([155, undefined, 155]);
  });
});

describe("blendSamples", () => {
  it("moves each value the given fraction of the way to its target", () => {
    const from: ChartSample[] = [{ distanceM: 0, elapsedSec: 0, paceSecPerKm: 300, heartRateBpm: 140 }];
    const to: ChartSample[] = [{ distanceM: 0, elapsedSec: 0, paceSecPerKm: 260, heartRateBpm: 160 }];

    expect(blendSamples(from, to, 0.25)[0]).toMatchObject({ paceSecPerKm: 290, heartRateBpm: 145 });
  });
});

describe("dateTicks", () => {
  const at = (year: number, month: number, day = 1) => new Date(year, month - 1, day).getTime();

  it("marks years across several of them", () => {
    expect(dateTicks(at(2018, 10, 7), at(2026, 10, 11), 4).map(({ label }) => label)).toEqual(["2020", "2022", "2024", "2026"]);
  });

  it("marks months within one", () => {
    const ticks = dateTicks(at(2026, 1, 20), at(2026, 9, 2), 4);

    expect(ticks.map(({ ms }) => ms)).toEqual([at(2026, 3), at(2026, 5), at(2026, 7), at(2026, 9)]);
    expect(ticks[0].label).toMatch(/2026/);
  });
});

describe("scale helpers", () => {
  it("ignores outliers when picking a range", () => {
    const paces = [...Array.from({ length: 200 }, () => 300), 1200];
    expect(robustExtent(paces)).toEqual([300, 300]);
  });

  it("picks round tick values", () => {
    expect(niceTicks(3, 97, 4)).toEqual([25, 50, 75]);
    expect(niceTicks(240, 330, 3)).toEqual([250, 300]);
    expect(durationTicks(236, 331, 3)).toEqual([240, 300]);
    expect(durationTicks(236, 331, 6)).toEqual([240, 260, 280, 300, 320]);
  });
});
