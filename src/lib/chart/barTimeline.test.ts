import { describe, expect, it } from "vitest";
import { distanceAtBarTime, timeAtBarDistance } from "./barTimeline";

// Lap 1, a 30 s beer drunk at 400 m, then lap 2.
const bars = [
  { startDistanceM: 0, endDistanceM: 400, startSec: 0, endSec: 100 },
  { startDistanceM: 400, endDistanceM: 400, startSec: 100, endSec: 130 },
  { startDistanceM: 400, endDistanceM: 800, startSec: 130, endSec: 230 },
];

describe("bar timeline", () => {
  it("reads the time inside a lap", () => {
    expect(timeAtBarDistance(bars, 200, "start")).toBe(50);
    expect(timeAtBarDistance(bars, 600, "end")).toBe(180);
  });

  it("starts a range at a beer after the beer and ends it before", () => {
    expect(timeAtBarDistance(bars, 400, "start")).toBe(130);
    expect(timeAtBarDistance(bars, 400, "end")).toBe(100);
  });

  it("clamps distances outside the bars", () => {
    expect(timeAtBarDistance(bars, -10, "start")).toBe(0);
    expect(timeAtBarDistance(bars, 900, "end")).toBe(230);
  });

  it("reads the distance at a time, holding still through a beer", () => {
    expect(distanceAtBarTime(bars, 50)).toBe(200);
    expect(distanceAtBarTime(bars, 115)).toBe(400);
    expect(distanceAtBarTime(bars, 180)).toBe(600);
    expect(distanceAtBarTime(bars, 300)).toBe(800);
  });
});
