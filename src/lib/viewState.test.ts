import { describe, expect, it } from "vitest";
import { ANY_COMPARED_RACE, decodeViewState, encodeViewState } from "./viewState";

describe("view state in the URL hash", () => {
  it("round-trips the race view", () => {
    const state = {
      raceType: "half" as const,
      distanceMode: "official" as const,
      selection: { startDistanceM: 12750, endDistanceM: 18050 },
      isZoomed: true,
    };
    expect(encodeViewState(state)).toBe("type=half&mode=official&sel=12750-18050&zoom=1");
    expect(decodeViewState(`#${encodeViewState(state)}`)).toEqual({ ...state, courseId: undefined, compared: {} });
  });

  it("ignores malformed or unknown values", () => {
    expect(decodeViewState("#type=marathonish&mode=gps&sel=9000-100&zoom=1")).toEqual({
      raceType: undefined,
      distanceMode: undefined,
      selection: undefined,
      isZoomed: false,
      courseId: undefined,
      compared: {},
    });
  });

  it("round-trips the library course a race is measured along", () => {
    const state = { distanceMode: "course" as const, courseId: "boston" };
    expect(encodeViewState(state)).toBe("mode=course&course=boston");
    expect(decodeViewState(`#${encodeViewState(state)}`)).toMatchObject(state);
  });

  it("round-trips each compared race's course and how it's compared", () => {
    const state = { compared: { "101": { courseId: "chicago-marathon" }, "102": { courseId: "boston", routeMode: "shared" as const }, "103": {} } };
    expect(encodeViewState(state)).toBe("compareCourse=101:chicago-marathon,102:boston&compareAs=102:shared");
    expect(decodeViewState(`#${encodeViewState(state)}`).compared).toEqual({ "101": state.compared["101"], "102": state.compared["102"] });
  });

  it("reads the course in a link from when one race was compared", () => {
    expect(decodeViewState("#compareCourse=chicago-marathon").compared).toEqual({ [ANY_COMPARED_RACE]: { courseId: "chicago-marathon" } });
  });

  it("ignores a course id that isn't one", () => {
    expect(decodeViewState("#course=../secrets").courseId).toBeUndefined();
    expect(decodeViewState("#compareCourse=../secrets,101:../secrets&compareAs=101:upside-down").compared).toEqual({});
  });
});
