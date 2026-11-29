import { describe, expect, it } from "vitest";
import { makeSegment } from "@/lib/analysis/segment";
import { matchStops } from "./matchStops";

const stop = (id: string, atM: number, seconds: number) =>
  makeSegment(id, `Stop at ${atM}`, "stops", { startDistanceM: atM, endDistanceM: atM + 5, startSec: 0, endSec: seconds });

describe("matchStops", () => {
  it("pairs stops at the same aid station and keeps the ones only one race made", () => {
    const reference = [stop("a", 20_000, 97), stop("b", 28_300, 197)];
    const other = [stop("x", 20_100, 287), stop("y", 36_500, 289)];

    const { segments, times } = matchStops(reference, other);

    expect(segments.map((segment) => segment.id)).toEqual(["a", "b", "other-y"]);
    expect(times.get("a")).toEqual({ referenceSec: 97, otherSec: 287 });
    expect(times.get("b")).toEqual({ referenceSec: 197, otherSec: null });
    expect(times.get("other-y")).toEqual({ referenceSec: null, otherSec: 289 });
  });

  it("uses each of the other race's stops once, for the nearest stop", () => {
    const reference = [stop("a", 10_000, 60), stop("b", 10_300, 90)];
    const other = [stop("x", 10_250, 120)];

    const { times } = matchStops(reference, other);

    expect(times.get("a")!.otherSec).toBeNull();
    expect(times.get("b")!.otherSec).toBe(120);
  });
});
