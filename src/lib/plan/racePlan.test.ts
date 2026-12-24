import { describe, expect, it } from "vitest";
import { makeSegment } from "@/lib/analysis/segment";
import type { PlanLeg, PlanLegKind } from "./planLegs";
import {
  clockAtDistance,
  EMPTY_PLAN,
  evenOutRest,
  finishSec,
  gelDistances,
  legAtDistance,
  longestGelGapSec,
  movePlan,
  maxChangeSec,
  nextGelDistance,
  parseGoalTime,
  plannedLegs,
  totalSec,
  type RacePlan,
} from "./racePlan";

const HOUR = 3600;

function leg(id: string, kind: PlanLegKind, [startKm, endKm]: [number, number], [startSec, endSec]: [number, number]): PlanLeg {
  return { ...makeSegment(id, "", "terrain", { startDistanceM: startKm * 1000, endDistanceM: endKm * 1000, startSec, endSec }), kind };
}

/** An hour up, five minutes at an aid station, then an hour and 55 minutes down. */
const LEGS = [
  leg("up", "climb", [0, 6], [0, HOUR]),
  leg("aid", "aid", [6, 6.01], [HOUR, HOUR + 300]),
  leg("down", "descent", [6.01, 20], [HOUR + 300, 3 * HOUR]),
];

const withGoal = (goalSec: number, changes: RacePlan["changes"] = {}): RacePlan => ({ ...EMPTY_PLAN, goalSec, changes });

describe("plannedLegs", () => {
  it("moves every later arrival when a leg changes", () => {
    const planned = plannedLegs(LEGS, withGoal(3 * HOUR, { up: { savedSec: 600, isByHand: true } }));
    expect(planned.map(({ arriveSec }) => arriveSec)).toEqual([0, 3000, 3300]);
    expect(finishSec(planned)).toBe(3 * HOUR - 600);
  });
});

describe("evenOutRest", () => {
  it("lands exactly on the goal and leaves the aid station alone", () => {
    const plan = evenOutRest(LEGS, withGoal(3 * HOUR - 1001));
    expect(finishSec(plannedLegs(LEGS, plan))).toBe(3 * HOUR - 1001);
    expect(plan.changes.aid).toBeUndefined();
  });

  it("keeps the legs set by hand, and the rest make up for one that got slower", () => {
    const plan = evenOutRest(LEGS, withGoal(3 * HOUR - 600, { up: { savedSec: -300, isByHand: true } }));
    expect(plan.changes.up).toEqual({ savedSec: -300, isByHand: true });
    expect(plan.changes.down.savedSec).toBe(900);
  });

  it("replaces its own earlier changes instead of adding to them", () => {
    const once = evenOutRest(LEGS, withGoal(3 * HOUR - 600));
    expect(evenOutRest(LEGS, once)).toEqual(once);
  });

  it("stops at the most a leg can change when the goal is out of reach", () => {
    const plan = evenOutRest(LEGS, withGoal(HOUR));
    expect(plan.changes.up.savedSec).toBeLessThanOrEqual(maxChangeSec(LEGS[0]));
    expect(finishSec(plannedLegs(LEGS, plan))).toBeGreaterThan(HOUR);
  });

  it("changes nothing when every running leg is set by hand", () => {
    const byHand = { savedSec: 60, isByHand: true };
    const plan = withGoal(2 * HOUR, { up: byHand, down: byHand });
    expect(evenOutRest(LEGS, plan)).toEqual(plan);
  });
});

describe("gels", () => {
  const planned = plannedLegs(LEGS, EMPTY_PLAN);

  it("reads the clock along a leg, and the arrival time at an aid station", () => {
    expect(clockAtDistance(planned, 3000)).toBe(HOUR / 2);
    expect(clockAtDistance(planned, 6000)).toBe(HOUR);
    expect(clockAtDistance(planned, 20000)).toBe(3 * HOUR);
    expect(legAtDistance(planned, 6000).leg.id).toBe("aid");
  });

  it("spaces gels by time and leaves the end of the race clear", () => {
    const clocksSec = gelDistances(planned, 40 * 60).map((distanceM) => Math.round(clockAtDistance(planned, distanceM)));
    expect(clocksSec).toEqual([2400, 4800, 7200, 9600]);
  });

  it("adds each gel in the leg's widest gap", () => {
    const first = nextGelDistance(LEGS[0], []);
    const second = nextGelDistance(LEGS[0], [{ id: "a", distanceM: first, note: "" }]);
    expect([first, second]).toEqual([3000, 1500]);
  });

  it("finds the longest stretch without one", () => {
    expect(longestGelGapSec(planned, [{ id: "a", distanceM: 3000, note: "" }])).toBe(2.5 * HOUR);
  });
});

describe("parseGoalTime", () => {
  it("reads two parts as hours for a long race and minutes for a short one", () => {
    expect(parseGoalTime("7:30", 8 * HOUR)).toBe(7.5 * HOUR);
    expect(parseGoalTime("17:30", 1100)).toBe(1050);
    expect(parseGoalTime("1:25:00", 5342)).toBe(5100);
  });

  it("rejects anything that isn't a time", () => {
    expect(parseGoalTime("fast", HOUR)).toBeNull();
    expect(parseGoalTime("", HOUR)).toBeNull();
  });
});

describe("movePlan", () => {
  /** The same course with the climb split by an aid station at 3 km. */
  const SPLIT = [
    leg("up-1", "climb", [0, 3], [0, 1700]),
    leg("table", "aid", [3, 3.01], [1700, 1820]),
    leg("up-2", "climb", [3.01, 6], [1820, 3520]),
    leg("aid", "aid", [6, 6.01], [3520, 3820]),
    leg("down", "descent", [6.01, 20], [3820, 3 * HOUR]),
  ];

  it("keeps each stretch's share of time gained when an aid station splits a leg", () => {
    const plan = movePlan(withGoal(3 * HOUR, { up: { savedSec: 360, isByHand: true } }), LEGS, SPLIT);
    expect(plan.changes).toEqual({ "up-1": { savedSec: 170, isByHand: true }, "up-2": { savedSec: 170, isByHand: true } });
  });

  it("stays on the goal when it was on it before", () => {
    const evened = evenOutRest(LEGS, withGoal(3 * HOUR, { up: { savedSec: -300, isByHand: true } }));
    const moved = movePlan(evened, LEGS, SPLIT);
    expect(finishSec(plannedLegs(SPLIT, moved))).toBe(totalSec(SPLIT));
  });

  it("keeps notes with their place, and drops one from a removed aid station", () => {
    const plan = { ...withGoal(3 * HOUR), notes: { "up-1": "Easy", "up-2": "Push", table: "Water", aid: "Poles" } };
    expect(movePlan(plan, SPLIT, LEGS).notes).toEqual({ up: "Easy. Push", aid: "Poles" });
  });
});
