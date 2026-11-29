import { describe, expect, it } from "vitest";
import { decodeViewState, encodeViewState } from "./viewState";

describe("view state in the URL hash", () => {
  it("round-trips the race view", () => {
    const state = {
      raceType: "half" as const,
      distanceMode: "official" as const,
      selection: { startDistanceM: 12750, endDistanceM: 18050 },
      isZoomed: true,
    };
    expect(encodeViewState(state)).toBe("type=half&mode=official&sel=12750-18050&zoom=1");
    expect(decodeViewState(`#${encodeViewState(state)}`)).toEqual({ ...state, courseId: undefined });
  });

  it("ignores malformed or unknown values", () => {
    expect(decodeViewState("#type=marathonish&mode=gps&sel=9000-100&zoom=1")).toEqual({
      raceType: undefined,
      distanceMode: undefined,
      selection: undefined,
      isZoomed: false,
      courseId: undefined,
    });
  });

  it("round-trips the library course a race is measured along", () => {
    const state = { distanceMode: "course" as const, courseId: "boston" };
    expect(encodeViewState(state)).toBe("mode=course&course=boston");
    expect(decodeViewState(`#${encodeViewState(state)}`)).toMatchObject(state);
  });

  it("ignores a course id that isn't one", () => {
    expect(decodeViewState("#course=../secrets").courseId).toBeUndefined();
  });
});
