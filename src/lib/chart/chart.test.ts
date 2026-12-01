import { describe, expect, it } from "vitest";
import { trackFromPace } from "@/lib/analysis/testTracks";
import type { TrackPoint } from "@/lib/track";
import { blendSamples, chartSamples, smoothSamples, type ChartSample } from "./chartSamples";
import { niceTicks, durationTicks, robustExtent } from "./scale";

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
