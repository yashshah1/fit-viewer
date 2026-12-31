import { describe, expect, it } from "vitest";
import { formatGap, parseDuration } from "./format";

it("reads typed race times", () => {
  expect(parseDuration("1:28:56")).toBe(5336);
  expect(parseDuration("88:56")).toBe(5336);
  expect(parseDuration(" 5336 ")).toBe(5336);
  expect(parseDuration("1:28:5x")).toBeNull();
  expect(parseDuration("")).toBeNull();
});

describe("formatGap", () => {
  it("signs a gap, and leaves one that rounds to nothing unsigned", () => {
    expect(formatGap(9.4)).toBe("+0:09");
    expect(formatGap(-75)).toBe("−1:15");
    expect(formatGap(-0.4)).toBe("0:00");
  });
});
