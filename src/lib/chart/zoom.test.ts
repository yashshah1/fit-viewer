import { describe, expect, it } from "vitest";
import { MIN_ZOOM_SPAN_M, pannedRange, zoomedRange } from "./zoom";

const full = { startDistanceM: 0, endDistanceM: 10_000 };

describe("zoomedRange", () => {
  it("zooms in around the anchor, which keeps its place on screen", () => {
    const range = zoomedRange(null, full, 0.5, 2_500)!;

    expect(range.endDistanceM - range.startDistanceM).toBe(5_000);
    // 2.5 km sat a quarter of the way across; it still does.
    expect(range.startDistanceM + 0.25 * 5_000).toBe(2_500);
  });

  it("stays inside the course when the anchor is near an end", () => {
    expect(zoomedRange(null, full, 0.5, 0)).toEqual({ startDistanceM: 0, endDistanceM: 5_000 });
    expect(zoomedRange(null, full, 0.5, 10_000)).toEqual({ startDistanceM: 5_000, endDistanceM: 10_000 });
  });

  it("returns to not zoomed once the view covers the whole course", () => {
    const zoomed = { startDistanceM: 2_000, endDistanceM: 8_000 };

    expect(zoomedRange(zoomed, full, 2, 5_000)).toBeNull();
    expect(zoomedRange(null, full, 2, 4_000)).toBeNull();
  });

  it("stops zooming in at the minimum span", () => {
    let range: ReturnType<typeof zoomedRange> = null;
    for (let step = 0; step < 20; step++) range = zoomedRange(range, full, 0.5, 5_000);

    expect(range!.endDistanceM - range!.startDistanceM).toBe(MIN_ZOOM_SPAN_M);
  });

  it("zooms out from a zoomed view around the anchor", () => {
    const zoomed = { startDistanceM: 4_000, endDistanceM: 6_000 };

    expect(zoomedRange(zoomed, full, 2, 5_000)).toEqual({ startDistanceM: 3_000, endDistanceM: 7_000 });
  });
});

describe("pannedRange", () => {
  const zoomed = { startDistanceM: 4_000, endDistanceM: 6_000 };

  it("moves the view along the course", () => {
    expect(pannedRange(zoomed, full, 500)).toEqual({ startDistanceM: 4_500, endDistanceM: 6_500 });
  });

  it("stops at either end without changing the span", () => {
    expect(pannedRange(zoomed, full, 99_999)).toEqual({ startDistanceM: 8_000, endDistanceM: 10_000 });
    expect(pannedRange(zoomed, full, -99_999)).toEqual({ startDistanceM: 0, endDistanceM: 2_000 });
  });

  it("leaves an unzoomed chart alone", () => {
    expect(pannedRange(null, full, 500)).toBeNull();
  });
});
