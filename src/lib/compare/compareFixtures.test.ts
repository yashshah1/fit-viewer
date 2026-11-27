import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace, detectRaceType } from "@/lib/analysis/analyzeRace";
import { positionAtDistance } from "@/lib/analysis/interpolate";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";
import { courseDelta } from "./courseDelta";
import { isSameCourse, projectOntoCourse } from "./projectOntoCourse";

const VICTORIA_2023 = "Victoria Half 1:28:56 PB.fit";
const RVM_2025 = "RVM 2025.fit";
const RVM_2026 = "RVM Half 2026.fit";
const SQUAMISH = "Squamish 50k 8-06.fit";
const HALVES = [VICTORIA_2023, RVM_2025, RVM_2026];

const METRES_PER_DEGREE_LAT = 111_195;

// Race files are personal and not committed, so these run only where the files exist.
const haveHalves = HALVES.every((fileName) => existsSync(`fixtures/${fileName}`));

/** The trimmed track the comparison UI will pass in. */
function loadMeasuredTrack(fileName: string): TrackPoint[] {
  const bytes = readFileSync(`fixtures/${fileName}`);
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const { track } = parseTrackFile(fileName, arrayBuffer);
  return analyzeRace(track, detectRaceType(track), "watch").measuredTrack;
}

/** Distance from each matched sample to the reference route at its course position, checked independently of the matcher. */
function offsetsFromRoute(reference: TrackPoint[], other: TrackPoint[], positionsM: (number | null)[]): number[] {
  return other
    .flatMap((point, index) => {
      const positionM = positionsM[index];
      const onRoute = positionM == null ? null : positionAtDistance(reference, positionM);
      if (!onRoute) return [];
      const [lat, lon] = onRoute;
      const northM = (point.lat! - lat) * METRES_PER_DEGREE_LAT;
      const eastM = (point.lon! - lon) * METRES_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
      return [Math.hypot(northM, eastM)];
    })
    .sort((a, b) => a - b);
}

describe.skipIf(!haveHalves)("matching the three half marathons", () => {
  const tracks = haveHalves ? Object.fromEntries(HALVES.map((name) => [name, loadMeasuredTrack(name)])) : {};

  for (const otherName of [VICTORIA_2023, RVM_2025]) {
    it(`projects ${otherName} onto the 2026 course within GPS error`, () => {
      const reference = tracks[RVM_2026];
      const other = tracks[otherName];

      const positionsM = projectOntoCourse(reference, other);
      const offsetsM = offsetsFromRoute(reference, other, positionsM);
      const matched = positionsM.filter((positionM) => positionM != null);

      // Measured: median 1.7 m and 1.6 m, 95th percentile 4.5 m and 4.3 m.
      expect(offsetsM[Math.floor(offsetsM.length / 2)]).toBeLessThan(5);
      expect(offsetsM[Math.floor(offsetsM.length * 0.95)]).toBeLessThan(10);
      expect(matched.length).toBe(other.length);
      expect(matched.every((positionM, index) => index === 0 || positionM >= matched[index - 1])).toBe(true);
    });
  }

  it("recognises every pair as the same course", () => {
    for (const a of HALVES) {
      for (const b of HALVES) expect(isSameCourse(tracks[a], tracks[b]), `${a} vs ${b}`).toBe(true);
    }
  });

  it("finds 2026 ahead of the 2023 PB at 17 km and behind at the finish", () => {
    const delta = courseDelta(tracks[VICTORIA_2023], tracks[RVM_2026]);
    const at17k = delta.find(({ positionM }) => positionM === 17000)!;
    const finish = delta[delta.length - 1];

    // Measured: −32.3 s at 17 km; +10 s at the finish, the difference in the two watch times (5342 s vs 5332 s).
    expect(at17k.deltaSec).toBeGreaterThan(-38);
    expect(at17k.deltaSec).toBeLessThan(-28);
    expect(finish.positionM).toBe(tracks[VICTORIA_2023].at(-1)!.distanceM);
    expect(finish.deltaSec).toBeCloseTo(10, 6);
  });

  it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("tells the Squamish 50k apart from the halves", () => {
    const squamish = loadMeasuredTrack(SQUAMISH);
    for (const half of HALVES) {
      expect(isSameCourse(squamish, tracks[half])).toBe(false);
      expect(isSameCourse(tracks[half], squamish)).toBe(false);
    }
  });
});
