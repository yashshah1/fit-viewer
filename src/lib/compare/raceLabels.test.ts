import { describe, expect, it } from "vitest";
import { raceLabels } from "./raceLabels";

const raceOn = (year: number, month: number, date: number, name = "Race") => ({ name, startMs: new Date(year, month - 1, date, 8).getTime() });

describe("raceLabels", () => {
  it("uses the years when every race is in a different one", () => {
    expect(raceLabels([raceOn(2023, 8, 6), raceOn(2024, 8, 10), raceOn(2026, 8, 8)])).toEqual(["2023", "2024", "2026"]);
  });

  it("uses the dates within one year, leaving the year out", () => {
    const labels = raceLabels([raceOn(2026, 5, 3), raceOn(2026, 10, 11)]);

    expect(new Set(labels).size).toBe(2);
    expect(labels.join()).not.toMatch(/2026/);
  });

  it("dates only the races that share a year, saying which year", () => {
    const labels = raceLabels([raceOn(2025, 5, 4), raceOn(2026, 5, 3), raceOn(2026, 10, 11)]);

    expect(labels[0]).toBe("2025");
    expect(labels[1]).toMatch(/3.*2026/);
    expect(labels[2]).toMatch(/11.*2026/);
  });

  it("falls back to plain words for two races on the same day", () => {
    expect(raceLabels([raceOn(2026, 5, 3), raceOn(2026, 5, 3)])).toEqual(["This race", "Other race"]);
  });

  it("names the runners when several ran the same day", () => {
    const races = [raceOn(2026, 10, 11, "Amir"), raceOn(2026, 10, 11, "Alb"), raceOn(2025, 10, 12, "Alb last year")];

    expect(raceLabels(races)).toEqual(["Amir", "Alb", "2025"]);
  });
});
