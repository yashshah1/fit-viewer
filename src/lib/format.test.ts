import { expect, it } from "vitest";
import { parseDuration } from "./format";

it("reads typed race times", () => {
  expect(parseDuration("1:28:56")).toBe(5336);
  expect(parseDuration("88:56")).toBe(5336);
  expect(parseDuration(" 5336 ")).toBe(5336);
  expect(parseDuration("1:28:5x")).toBeNull();
  expect(parseDuration("")).toBeNull();
});
