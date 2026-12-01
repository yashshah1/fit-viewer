import { describe, expect, it } from "vitest";
import { analyzeRace, detectRaceType } from "./analyzeRace";
import { findBeerMileLegs } from "./beerMile";
import { trackFromStretches } from "./testTracks";

const RUN_MPS = 4;
/** 100 s at 4 m/s, a 400 m lap. */
const LAP: [number, number] = [100, RUN_MPS];
const beer = (durationSec: number): [number, number] => [durationSec, 0];

describe("beer mile", () => {
  const race = trackFromStretches([beer(20), LAP, beer(30), LAP, beer(40), LAP, beer(50), LAP]);

  it("splits the race into four beers and four laps", () => {
    const legs = findBeerMileLegs(race)!;

    expect(legs.map(({ leg, startSec, endSec }) => [leg, endSec - startSec])).toEqual([
      ["beer", 20],
      ["lap", 100],
      ["beer", 30],
      ["lap", 100],
      ["beer", 40],
      ["lap", 100],
      ["beer", 50],
      ["lap", 100],
    ]);
  });

  it("is detected, and a road 5k with a few stops is not", () => {
    const fiveK = trackFromStretches([[400, RUN_MPS], beer(30), [400, RUN_MPS], beer(30), [450, RUN_MPS]]);

    expect(detectRaceType(race)).toBe("beer-mile");
    expect(detectRaceType(fiveK)).toBe("5k");
  });

  it("totals drinking and running time and finds the fastest and slowest beer", () => {
    const { beerMile } = analyzeRace(race, "beer-mile", "watch");

    expect(beerMile!.drinkingSec).toBe(140);
    expect(beerMile!.runningSec).toBe(400);
    expect(beerMile!.fastestBeer.label).toBe("Beer 1");
    expect(beerMile!.slowestBeer.label).toBe("Beer 4");
    expect(beerMile!.legs.map((leg) => leg.label)).toEqual([
      "Beer 1",
      "Lap 1",
      "Beer 2",
      "Lap 2",
      "Beer 3",
      "Lap 3",
      "Beer 4",
      "Lap 4",
    ]);
  });

  it("numbers the beers from 2 when the watch started after the first", () => {
    const lateStart = trackFromStretches([LAP, beer(30), LAP, beer(40), LAP, beer(50), LAP]);
    const { beerMile } = analyzeRace(lateStart, "beer-mile", "watch");

    expect(beerMile!.isFirstBeerMissing).toBe(true);
    expect(beerMile!.legs.map((leg) => leg.label).slice(0, 3)).toEqual(["Lap 1", "Beer 2", "Lap 2"]);
  });

  it("splits a penalty lap off the end of lap 4", () => {
    const withPenalty = trackFromStretches([beer(20), LAP, beer(30), LAP, beer(40), LAP, beer(50), LAP, LAP]);
    const legs = findBeerMileLegs(withPenalty)!;

    expect(legs.map(({ leg }) => leg).slice(-3)).toEqual(["beer", "lap", "penalty"]);
    expect(legs.at(-1)!.endSec - legs.at(-1)!.startSec).toBeCloseTo(99.7, 1);
  });

  it("holds distance still through each beer and makes each lap a quarter mile in official mode", () => {
    // GPS drift while standing adds a few metres per beer.
    const drifting = trackFromStretches([beer(20), LAP, [30, 0.2], LAP, [40, 0.2], LAP, [50, 0.2], LAP]);
    const { beerMile, totalDistanceM } = analyzeRace(drifting, "beer-mile", "official");

    expect(totalDistanceM).toBeCloseTo(1609.344, 6);
    for (const leg of beerMile!.legs) {
      const distanceM = leg.endDistanceM - leg.startDistanceM;
      expect(distanceM).toBeCloseTo(leg.beerMileLeg === "beer" ? 0 : 402.336, 6);
    }
  });

  it("finds no beers in a recording with too few stops", () => {
    const twoBeers = trackFromStretches([LAP, beer(30), LAP, beer(40), [200, RUN_MPS]]);

    expect(findBeerMileLegs(twoBeers)).toBeNull();
    expect(analyzeRace(twoBeers, "beer-mile", "watch").beerMile).toBeNull();
  });
});
