import { describe, expect, it } from "vitest";
import { anniversaryWindows, isSameRace } from "./sameRace";
import type { ActivitySummary } from "./types";

const DAY_SEC = 24 * 60 * 60;
const rvm2026 = Date.UTC(2026, 9, 11, 15, 45);
const victoriaStart = { lat: 48.4222, lon: -123.3657 };

function summary(overrides: Partial<ActivitySummary>): ActivitySummary {
  return {
    id: 1,
    name: "Victoria Half",
    sportType: "Run",
    startDateLocal: "2025-10-12T08:45:00Z",
    distanceM: 21_250,
    movingSec: 5400,
    elapsedSec: 5420,
    elevationGainM: 120,
    isRace: true,
    start: victoriaStart,
    ...overrides,
  };
}

describe("anniversaryWindows", () => {
  it("covers three weeks either side of the date in each of the five earlier years", () => {
    const windows = anniversaryWindows(rvm2026, Date.UTC(2026, 10, 27));
    expect(windows.map((window) => new Date(window.after * 1000).getUTCFullYear())).toEqual([2025, 2024, 2023, 2022, 2021]);
    const lastYear = windows[0];
    expect(lastYear.after).toBe(Date.UTC(2025, 8, 20, 15, 45) / 1000);
    expect(lastYear.before - lastYear.after).toBe(42 * DAY_SEC);
  });

  it("includes later years and stops at today", () => {
    const today = Date.UTC(2026, 9, 20);
    const windows = anniversaryWindows(Date.UTC(2024, 9, 13), today);
    expect(windows.map((window) => new Date(window.after * 1000).getUTCFullYear())).toEqual([2026, 2025, 2023, 2022, 2021, 2020, 2019]);
    expect(windows[0].before).toBe(today / 1000);
  });

  it("skips a later year whose window hasn't started", () => {
    const windows = anniversaryWindows(Date.UTC(2025, 11, 20), Date.UTC(2026, 10, 1));
    expect(windows.map((window) => new Date(window.after * 1000).getUTCFullYear())).toEqual([2024, 2023, 2022, 2021, 2020]);
  });
});

describe("isSameRace", () => {
  const race = { distanceM: 21_200, start: victoriaStart };

  it("matches a similar distance from the same start", () => {
    expect(isSameRace(summary({}), race)).toBe(true);
  });

  it("allows 3% short and 5% long", () => {
    expect(isSameRace(summary({ distanceM: 20_600 }), race)).toBe(true);
    expect(isSameRace(summary({ distanceM: 20_500 }), race)).toBe(false);
    expect(isSameRace(summary({ distanceM: 22_250 }), race)).toBe(true);
    expect(isSameRace(summary({ distanceM: 22_300 }), race)).toBe(false);
  });

  it("rejects a run of the same length that started elsewhere", () => {
    expect(isSameRace(summary({ start: { lat: 48.45, lon: -123.3657 } }), race)).toBe(false);
    expect(isSameRace(summary({ start: null }), race)).toBe(false);
  });

  it("matches on distance alone when the race has no GPS", () => {
    expect(isSameRace(summary({ start: null }), { distanceM: 21_200, start: null })).toBe(true);
  });
});
