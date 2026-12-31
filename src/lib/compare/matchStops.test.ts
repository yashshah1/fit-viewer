import { describe, expect, it } from "vitest";
import { makeSegment } from "@/lib/analysis/segment";
import { matchStops } from "./matchStops";

const stop = (id: string, atM: number, seconds: number) =>
  makeSegment(id, `Stop at ${atM}`, "stops", { startDistanceM: atM, endDistanceM: atM + 5, startSec: 0, endSec: seconds });

describe("matchStops", () => {
  it("pairs stops at the same aid station and keeps the ones only one race made", () => {
    const reference = [stop("a", 20_000, 97), stop("b", 28_300, 197)];
    const other = [stop("x", 20_100, 287), stop("y", 36_500, 289)];

    const { segments, times } = matchStops(reference, new Map([["alb", other]]));

    expect(segments.map((segment) => segment.id)).toEqual(["a", "b", "other-alb-y"]);
    expect(times.get("a")).toEqual({ referenceSec: 97, otherSecById: new Map([["alb", 287]]) });
    expect(times.get("b")).toEqual({ referenceSec: 197, otherSecById: new Map() });
    expect(times.get("other-alb-y")).toEqual({ referenceSec: null, otherSecById: new Map([["alb", 289]]) });
  });

  it("uses each of the other race's stops once, for the nearest stop", () => {
    const reference = [stop("a", 10_000, 60), stop("b", 10_300, 90)];

    const { times } = matchStops(reference, new Map([["alb", [stop("x", 10_250, 120)]]]));

    expect(times.get("a")!.otherSecById.get("alb")).toBeUndefined();
    expect(times.get("b")!.otherSecById.get("alb")).toBe(120);
  });

  it("puts two races that stopped where the reference didn't on one row", () => {
    const stopsById = new Map([
      ["alb", [stop("x", 15_000, 60)]],
      ["amir", [stop("x", 15_200, 80)]],
    ]);

    const { segments, times } = matchStops([stop("a", 5000, 30)], stopsById);

    expect(segments.map((segment) => segment.id)).toEqual(["a", "other-alb-x"]);
    expect(times.get("other-alb-x")!.otherSecById).toEqual(new Map([["alb", 60], ["amir", 80]]));
  });
});
