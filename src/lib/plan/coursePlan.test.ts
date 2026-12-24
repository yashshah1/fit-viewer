import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace } from "@/lib/analysis/analyzeRace";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";
import { evenEffortCost, planCourse, readAidDistances, type AidStation } from "./coursePlan";
import { planLegs, type PlanLeg } from "./planLegs";
import { clockAtDistance, EMPTY_PLAN, plannedLegs } from "./racePlan";

const HOUR = 3600;

/** Flat for 2 km, up 400 m over 4 km, then back down over 4 km. */
const OVER_ONE_HILL: TrackPoint[] = Array.from({ length: 201 }, (_, index) => {
  const distanceM = index * 50;
  return { elapsedSec: 0, distanceM, altitudeM: Math.max(0, 400 - Math.abs(distanceM - 6000) * 0.1) };
});
const AID: AidStation = { id: "table", distanceM: 4000, stopSec: 120 };

const paceSecPerKm = ({ durationSec, startDistanceM, endDistanceM }: { durationSec: number; startDistanceM: number; endDistanceM: number }) =>
  durationSec / ((endDistanceM - startDistanceM) / 1000);

describe("planCourse", () => {
  it("finishes on the goal, slowest up the hill and only a little faster down it", () => {
    const { legs } = planCourse(OVER_ONE_HILL, { goalSec: HOUR, aidStations: [], slowdownAt: null });
    const [flat, climb, descent] = legs.map(paceSecPerKm);
    expect(legs.map((leg) => leg.kind)).toEqual(["rolling", "climb", "descent"]);
    expect(legs.reduce((sum, leg) => sum + leg.durationSec, 0)).toBe(HOUR);
    expect(climb).toBeGreaterThan(flat * 1.4);
    expect(descent).toBeLessThan(flat);
    expect(descent).toBeGreaterThan(flat * 0.8);
  });

  it("fits a stop inside the goal by asking the running legs to be faster", () => {
    const { legs } = planCourse(OVER_ONE_HILL, { goalSec: HOUR, aidStations: [AID], slowdownAt: null });
    const aid = legs.find((leg) => leg.id === "table")!;
    expect(legs.map((leg) => leg.kind)).toEqual(["rolling", "climb", "aid", "climb", "descent"]);
    expect(aid.durationSec).toBe(120);
    expect(legs[legs.length - 1].endSec).toBe(HOUR);
  });

  it("slows the legs run in the heat and says what the heat costs", () => {
    const cool = planCourse(OVER_ONE_HILL, { goalSec: HOUR, aidStations: [], slowdownAt: null });
    const hotLater = planCourse(OVER_ONE_HILL, { goalSec: HOUR, aidStations: [], slowdownAt: (clockSec) => (clockSec > HOUR / 2 ? 0.1 : 0) });
    expect(hotLater.legs[0].durationSec).toBeLessThan(cool.legs[0].durationSec);
    expect(hotLater.legs[2].durationSec).toBeGreaterThan(cool.legs[2].durationSec);
    expect(hotLater.legs[2].endSec).toBe(HOUR);
    expect(cool.weatherCostSec).toBe(0);
    expect(hotLater.weatherCostSec).toBeGreaterThan(100);
    expect(hotLater.weatherCostSec).toBeLessThan(HOUR * 0.1);
  });

  it("paces a course without elevation evenly", () => {
    const flat = OVER_ONE_HILL.map(({ distanceM }) => ({ elapsedSec: 0, distanceM }));
    const { legs } = planCourse(flat, { goalSec: HOUR, aidStations: [], slowdownAt: null });
    expect(new Set(legs.map((leg) => Math.round(paceSecPerKm(leg)))).size).toBe(1);
  });
});

describe("readAidDistances", () => {
  it("reads a list the way race websites write them", () => {
    expect(readAidDistances("2.5, 4  6.1", "km", OVER_ONE_HILL, [])).toEqual({ distancesM: [2500, 4000, 6100], rejected: [] });
  });

  it("hands back what isn't on the course or is already there", () => {
    expect(readAidDistances("4, 12, table, 7", "km", OVER_ONE_HILL, [AID])).toEqual({ distancesM: [7000], rejected: ["4", "12", "table"] });
  });
});

describe("evenEffortCost", () => {
  it("is quickest on a gentle descent and slower than flat on a steep one", () => {
    expect(evenEffortCost(0)).toBe(1);
    expect(evenEffortCost(-0.09)).toBeCloseTo(0.88, 6);
    expect(evenEffortCost(-0.2)).toBeGreaterThan(1);
    expect(evenEffortCost(0.1)).toBeGreaterThan(1.5);
  });
});

// Race files are personal and not committed, so each check runs only where its file exists.
describe("planCourse against real trail races", () => {
  for (const [fileName, worstShare] of [["Squamish 50k 8-06.fit", 0.08], ["Squamish_2023_50K.fit", 0.13], ["Squamish_2023_50M.fit", 0.12], ["Squamish_2024_50M.fit", 0.17]] as const) {
    it.skipIf(!existsSync(`fixtures/${fileName}`))(`${fileName} puts at most ${worstShare * 100}% of the time on the wrong leg`, () => {
      const bytes = readFileSync(`fixtures/${fileName}`);
      const { track } = parseTrackFile(fileName, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      const actual = planLegs(analyzeRace(track, "trail", "watch"));
      const aidStations = actual
        .filter((leg) => leg.kind === "aid")
        .map((leg) => ({ id: leg.id, distanceM: leg.startDistanceM, stopSec: leg.durationSec }));
      const goalSec = actual.reduce((sum, leg) => sum + leg.durationSec, 0);
      const course = analyzeRace(track, "trail", "watch").measuredTrack.map(({ distanceM, altitudeM }) => ({ elapsedSec: 0, distanceM, altitudeM }));
      const planned = planCourse(course, { goalSec, aidStations, slowdownAt: null }).legs;

      const clocks = plannedLegs(planned, EMPTY_PLAN);
      const plannedSec = (leg: PlanLeg) => clockAtDistance(clocks, leg.endDistanceM) - clockAtDistance(clocks, leg.startDistanceM);
      const running = actual.filter((leg) => leg.kind !== "aid");
      const misplacedSec = running.reduce((sum, leg) => sum + Math.abs(plannedSec(leg) - leg.durationSec), 0);
      expect(misplacedSec / goalSec).toBeLessThan(worstShare);
    });
  }
});
