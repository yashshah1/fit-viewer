import { expect, it } from "vitest";
import { formatDistance, paceInUnits } from "./units";

it("converts distances and paces to miles", () => {
  expect(formatDistance(21097.5, "mi")).toBe("13.11");
  expect(formatDistance(21097.5, "km", 1)).toBe("21.1");
  expect(paceInUnits(300, "mi")).toBeCloseTo(482.8, 1);
  expect(paceInUnits(300, "km")).toBe(300);
});
