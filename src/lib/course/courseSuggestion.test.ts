import { describe, expect, it } from "vitest";
import { courseProblemMessage, watchDistanceError } from "./courseSuggestion";

describe("watchDistanceError", () => {
  it("flags a marathon the watch measured over 1% long", () => {
    expect(watchDistanceError("full", 43410)).toEqual({ watchDistanceM: 43410, officialDistanceM: 42195 });
  });

  it("flags a watch that measured short, as in tunnels", () => {
    expect(watchDistanceError("half", 20700)).not.toBeNull();
  });

  it("leaves a watch within 1% alone", () => {
    expect(watchDistanceError("half", 21250)).toBeNull();
  });

  it("leaves a race shown as the wrong type alone, since a course can't fix that", () => {
    expect(watchDistanceError("full", 21130)).toBeNull();
    expect(watchDistanceError("half", 42500)).toBeNull();
  });

  it("has nothing to say about trail races, which have no official distance", () => {
    expect(watchDistanceError("trail", 52000)).toBeNull();
  });
});

describe("courseProblemMessage", () => {
  it("names the course and how far off the run was", () => {
    expect(courseProblemMessage({ reason: "different-start", startGapM: 2400 }, "Chicago Marathon")).toBe(
      "Chicago Marathon starts 2.4 km from where this run started.",
    );
    expect(courseProblemMessage({ reason: "partial-course", coveredShare: 0.48 }, "Chicago Marathon")).toBe(
      "This run covers only 48% of Chicago Marathon.",
    );
  });
});
