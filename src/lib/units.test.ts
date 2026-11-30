import { expect, it } from "vitest";
import { formatDistance, formatPace, paceInUnits } from "./units";

it("converts distances and paces to miles", () => {
  expect(formatDistance(21097.5, "mi")).toBe("13.11");
  expect(formatDistance(21097.5, "km", 1)).toBe("21.1");
  expect(paceInUnits(300, "mi")).toBeCloseTo(482.8, 1);
  expect(paceInUnits(300, "km")).toBe(300);
});

it("gives lap paces in seconds with tenths, and road paces as m:ss", () => {
  // 3:41/km is 88.4 s per 400 m.
  expect(formatPace(paceInUnits(221, "400"), "400")).toBe("88.4");
  expect(formatPace(paceInUnits(225, "400"), "400")).toBe("90.0");
  expect(formatPace(paceInUnits(221, "km"), "km")).toBe("3:41");
});
