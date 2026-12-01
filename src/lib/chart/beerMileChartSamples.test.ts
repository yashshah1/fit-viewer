import { describe, expect, it } from "vitest";
import { analyzeRace } from "@/lib/analysis/analyzeRace";
import { trackFromStretches } from "@/lib/analysis/testTracks";
import { beerMileChartSamples } from "./chartSamples";

describe("beerMileChartSamples", () => {
  // Beer 1 for 20 s, then four 100 s laps at 4 m/s (4:10 /km) with 30 s beers between.
  const lap: [number, number] = [100, 4];
  const track = trackFromStretches([[20, 0], lap, [30, 0], lap, [30, 0], lap, [30, 0], lap]).map((point) => ({
    ...point,
    heartRateBpm: 150,
  }));
  const { measuredTrack, beerMile } = analyzeRace(track, "beer-mile", "official");
  const samples = beerMileChartSamples(measuredTrack, beerMile!.legs, 2);
  const sampleAt = (elapsedSec: number) => samples.find((sample) => sample.elapsedSec === elapsedSec)!;

  it("samples every 2 s from start to finish", () => {
    expect(samples[0].elapsedSec).toBe(0);
    expect(samples.at(-1)!.elapsedSec).toBe(510);
  });

  it("keeps heart rate through a beer but leaves its pace blank", () => {
    expect(sampleAt(130).paceSecPerKm).toBeUndefined();
    expect(sampleAt(130).heartRateBpm).toBe(150);
  });

  it("measures pace within the lap, so the beer just after doesn't slow it", () => {
    // 2 s before the end of lap 1: a quarter mile in 100 s.
    expect(sampleAt(118).paceSecPerKm).toBeCloseTo(100 / 0.402336, 6);
  });
});
