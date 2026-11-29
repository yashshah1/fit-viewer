import { describe, expect, it } from "vitest";
import { climbsAndDescents, rollingSections } from "./climbs";
import { trackFromPace } from "./testTracks";

/** Piecewise-linear profile: altitude at each listed distance, straight lines between. */
function trackWithProfile(corners: [distanceM: number, altitudeM: number][]) {
  const totalM = corners[corners.length - 1][0];
  return trackFromPace(totalM, () => 300).map((point) => {
    const after = corners.findIndex(([distanceM]) => distanceM >= point.distanceM);
    if (after <= 0) return { ...point, altitudeM: corners[0][1] };
    const [fromM, fromAltitudeM] = corners[after - 1];
    const [toM, toAltitudeM] = corners[after];
    const fraction = (point.distanceM - fromM) / (toM - fromM);
    return { ...point, altitudeM: fromAltitudeM + fraction * (toAltitudeM - fromAltitudeM) };
  });
}

describe("climbsAndDescents", () => {
  it("finds a climb and a descent and trims the flat ground around them", () => {
    const track = trackWithProfile([
      [0, 100],
      [1000, 100],
      [3000, 300],
      [4000, 300],
      [5500, 150],
      [7000, 150],
    ]);

    const { climbs, descents } = climbsAndDescents(track);

    expect(climbs.map((climb) => climb.label)).toEqual(["Climb 1"]);
    expect(climbs[0].startDistanceM).toBeCloseTo(1000, -2);
    expect(climbs[0].endDistanceM).toBeCloseTo(3000, -2);
    expect(climbs[0].startSec).toBeCloseTo(climbs[0].startDistanceM * 0.3, 6);
    expect(descents.map((descent) => [descent.label, descent.group])).toEqual([["Descent 1", "terrain"]]);
    expect(descents[0].startDistanceM).toBeCloseTo(4000, -2);
    expect(descents[0].endDistanceM).toBeCloseTo(5500, -2);
  });

  it("keeps a climb whole across a dip smaller than 20 m", () => {
    const track = trackWithProfile([
      [0, 0],
      [1000, 100],
      [1150, 85],
      [2000, 200],
      [2500, 200],
    ]);

    const { climbs, descents } = climbsAndDescents(track);

    expect(climbs).toHaveLength(1);
    expect(climbs[0].endDistanceM).toBeCloseTo(2000, -2);
    expect(descents).toEqual([]);
  });

  it("ignores short hills and long gentle drifts", () => {
    const track = trackWithProfile([
      [0, 0],
      [500, 50],
      [1000, 0],
      [7000, 150],
    ]);

    expect(climbsAndDescents(track)).toEqual({ climbs: [], descents: [] });
  });

  it("finds nothing without altitude", () => {
    expect(climbsAndDescents(trackFromPace(5000, () => 300))).toEqual({ climbs: [], descents: [] });
  });
});

describe("rollingSections", () => {
  it("fills the ground between climbs and descents so the course reads in order", () => {
    const track = trackWithProfile([
      [0, 100],
      [1000, 100],
      [3000, 300],
      [4000, 300],
      [5500, 150],
      [7000, 150],
    ]);
    const { climbs, descents } = climbsAndDescents(track);
    const hills = [...climbs, ...descents].sort((a, b) => a.startDistanceM - b.startDistanceM);

    const rolling = rollingSections(track, hills);
    const inOrder = [...hills, ...rolling].sort((a, b) => a.startDistanceM - b.startDistanceM);

    expect(inOrder.map((segment) => segment.label)).toEqual(["Rolling 1", "Climb 1", "Rolling 2", "Descent 1", "Rolling 3"]);
    expect(rolling.every((segment) => segment.terrain === "rolling" && segment.group === "terrain")).toBe(true);
    expect(rolling[0].startDistanceM).toBe(0);
    expect(rolling[1].startDistanceM).toBe(climbs[0].endDistanceM);
    expect(rolling[2].endDistanceM).toBe(7000);
  });

  it("skips the short turn between a climb and the descent off its top", () => {
    const track = trackWithProfile([
      [0, 100],
      [2000, 300],
      [2100, 300],
      [4000, 100],
    ]);
    const { climbs, descents } = climbsAndDescents(track);

    expect(rollingSections(track, [...climbs, ...descents])).toEqual([]);
  });
});
