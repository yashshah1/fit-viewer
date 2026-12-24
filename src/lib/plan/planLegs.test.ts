import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace, detectRaceType } from "@/lib/analysis/analyzeRace";
import { trackFromPace, trackFromStretches } from "@/lib/analysis/testTracks";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";
import { planLegs } from "./planLegs";

/** Up 300 m over the first 5 km and back down over the next 5. */
const overOneHill = (track: TrackPoint[]) =>
  track.map((point) => ({ ...point, altitudeM: 300 - Math.abs(point.distanceM - 5000) * 0.06 }));

describe("planLegs", () => {
  it("ends a leg at an aid station partway up a climb", () => {
    const track = overOneHill(trackFromStretches([[1000, 2.5], [120, 0], [3000, 2.5]]));
    const legs = planLegs(analyzeRace(track, "trail", "watch"));
    expect(legs.map((leg) => leg.kind)).toEqual(["climb", "aid", "climb", "descent"]);
    expect(legs[1].durationSec).toBeCloseTo(120, -1);
  });

  it("treats stops a few steps apart as one aid station", () => {
    const track = overOneHill(trackFromStretches([[1000, 2.5], [90, 0], [20, 1], [90, 0], [2992, 2.5]]));
    const legs = planLegs(analyzeRace(track, "trail", "watch"));
    expect(legs.filter((leg) => leg.kind === "aid")).toHaveLength(1);
  });

  it("cuts a road race into 5 km stretches, with a short last one", () => {
    const track = trackFromPace(21097.5, () => 270);
    const legs = planLegs(analyzeRace(track, "half", "official"));
    expect(legs.map((leg) => Math.round((leg.endDistanceM - leg.startDistanceM) / 100) / 10)).toEqual([5, 5, 5, 5, 1.1]);
    expect(legs.every((leg) => leg.kind === "stretch")).toBe(true);
  });
});

// Race files are personal and not committed, so each check runs only where its file exists.
describe("planLegs on sample races", () => {
  for (const fileName of ["Squamish 50k 8-06.fit", "Squamish_2024_50M.fit", "Squamish_2023_50K.fit"]) {
    it.skipIf(!existsSync(`fixtures/${fileName}`))(`${fileName} is covered end to end`, () => {
      const bytes = readFileSync(`fixtures/${fileName}`);
      const { track } = parseTrackFile(fileName, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      const analysis = analyzeRace(track, detectRaceType(track), "watch");
      const legs = planLegs(analysis);

      legs.slice(1).forEach((leg, index) => {
        expect(leg.startSec).toBe(legs[index].endSec);
        expect(leg.startDistanceM).toBe(legs[index].endDistanceM);
      });
      expect(legs.reduce((sum, leg) => sum + leg.durationSec, 0)).toBeCloseTo(analysis.totalSec, -1);
      expect(legs.every((leg) => leg.durationSec > 0)).toBe(true);
    });
  }
});
