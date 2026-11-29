import { describe, expect, it } from "vitest";
import { raceLabels } from "./raceLabels";

describe("raceLabels", () => {
  it("uses the years when the races are in different years", () => {
    expect(raceLabels(new Date(2023, 7, 6).getTime(), new Date(2024, 7, 10).getTime())).toEqual({ referenceLabel: "2023", label: "2024" });
  });

  it("uses the dates within one year", () => {
    const labels = raceLabels(new Date(2026, 4, 3).getTime(), new Date(2026, 9, 11).getTime());
    expect(labels.referenceLabel).not.toBe(labels.label);
    expect(labels.referenceLabel).not.toMatch(/2026/);
  });

  it("falls back to plain words for two races on the same day", () => {
    const morning = new Date(2026, 4, 3, 8).getTime();
    expect(raceLabels(morning, morning + 3_600_000)).toEqual({ referenceLabel: "This race", label: "Other race" });
  });
});
