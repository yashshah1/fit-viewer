// @vitest-environment happy-dom
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace, detectRaceType } from "@/lib/analysis/analyzeRace";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import { trackAlong, type RoutePoint } from "@/lib/compare/testRoutes";
import { haversineM } from "@/lib/geo";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";
import type { TrackPoint } from "@/lib/track";
import { parseCourseGpx, stretchCourse, type CourseRoute } from "./parseCourseGpx";
import { courseEndingWhereRunStopped, snapToCourse, type SnapResult } from "./snapToCourse";

const SEC_PER_KM = 240;
const METRES_PER_DEGREE_LAT = 111_195;

// 5 km: east 3 km, north 1 km, back west 1 km.
const ROUTE: RoutePoint[] = [
  { x: 0, y: 0 },
  { x: 3000, y: 0 },
  { x: 3000, y: 1000 },
  { x: 2000, y: 1000 },
];
const COURSE: CourseRoute = { name: "Test course", points: trackAlong(ROUTE, { stepM: 50 }).map((point) => ({ ...point, elapsedSec: 0 })) };

/** The route run at a steady pace, with GPS fixes zig-zagging either side of it the way they do between buildings. */
function noisyRecording(route: RoutePoint[], noiseM: number): TrackPoint[] {
  const fixes = trackAlong(route, { stepM: 5, secPerKm: SEC_PER_KM }).map((point, index) => {
    const offsetM = index % 2 === 0 ? noiseM : -noiseM;
    return { ...point, lat: point.lat + offsetM / METRES_PER_DEGREE_LAT, heartRateBpm: 150 + (index % 7) };
  });
  return withWatchDistance(fixes);
}

/** Distance as a watch sums it, from one fix to the next, so noise adds to it. */
function withWatchDistance(track: TrackPoint[]): TrackPoint[] {
  let distanceM = 0;
  let previous: TrackPoint | undefined;
  return track.map((point) => {
    if (previous?.lat != null && point.lat != null) distanceM += haversineM(previous as { lat: number; lon: number }, point as { lat: number; lon: number });
    if (point.lat != null) previous = point;
    return { ...point, distanceM };
  });
}

function snapped(result: SnapResult): TrackPoint[] {
  if (!("track" in result)) throw new Error(`Expected a snapped track, got ${JSON.stringify(result.problem)}`);
  return result.track;
}

function kmSplitsSec(track: TrackPoint[]): number[] {
  const finishM = track[track.length - 1].distanceM;
  const splits: number[] = [];
  for (let km = 1; km * 1000 <= finishM + 1e-6; km++) splits.push(timeAtDistance(track, km * 1000) - timeAtDistance(track, (km - 1) * 1000));
  return splits;
}

describe("snapToCourse", () => {
  it("measures a noisy recording by the course, so every km split is the true one", () => {
    const recording = noisyRecording(ROUTE, 12);
    expect(recording[recording.length - 1].distanceM).toBeGreaterThan(5000 * 1.5);

    const track = snapped(snapToCourse(recording, COURSE));

    expect(track[track.length - 1].distanceM).toBeCloseTo(5000, 0);
    // On the northbound leg the noise runs along the course, which no matching can see past:
    // a split boundary can be off by the 12 m of noise, 2.9 s at this pace, but the error never builds up.
    for (const splitSec of kmSplitsSec(track)) expect(Math.abs(splitSec - SEC_PER_KM)).toBeLessThan(3);
  });

  it("keeps every sample's time and sensors, and moves its position onto the course line", () => {
    const recording = noisyRecording(ROUTE, 12);
    const track = snapped(snapToCourse(recording, COURSE));

    expect(track).toHaveLength(recording.length);
    track.forEach((point, index) => {
      expect(point.elapsedSec).toBe(recording[index].elapsedSec);
      expect(point.heartRateBpm).toBe(recording[index].heartRateBpm);
    });
    // The first leg runs due east along the origin's latitude.
    const onFirstLeg = track.filter((point) => point.distanceM > 100 && point.distanceM < 2900);
    for (const point of onFirstLeg) expect(Math.abs(point.lat! - COURSE.points[0].lat!) * METRES_PER_DEGREE_LAT).toBeLessThan(0.5);
  });

  it("places samples through a GPS dropout by time", () => {
    const recording = noisyRecording(ROUTE, 3).map((point, index) =>
      index >= 300 && index < 360 ? { ...point, lat: undefined, lon: undefined } : point,
    );

    const track = snapped(snapToCourse(recording, COURSE));

    // Samples are 5 m apart, so the dropout covers 1500–1800 m.
    expect(track[330].distanceM).toBeCloseTo(1650, 0);
    for (const splitSec of kmSplitsSec(track)) expect(splitSec).toBeCloseTo(SEC_PER_KM, 0);
  });

  it("holds a corral start at the start line until the runner crosses it", () => {
    const corral = trackAlong([{ x: -600, y: 0 }, { x: 0, y: 0 }], { stepM: 5, secPerKm: 600 });
    const race = trackAlong(ROUTE, { stepM: 5, secPerKm: SEC_PER_KM }).map((point) => ({
      ...point,
      elapsedSec: point.elapsedSec + corral[corral.length - 1].elapsedSec,
    }));
    const recording = withWatchDistance([...corral, ...race.slice(1)]);

    const track = snapped(snapToCourse(recording, COURSE));

    expect(track.slice(0, corral.length - 20).every((point) => point.distanceM === 0)).toBe(true);
    expect(kmSplitsSec(track)[1]).toBeCloseTo(SEC_PER_KM, 0);
  });

  it("says how much course was left when the watch stopped short of the finish", () => {
    const stoppedEarly = trackAlong([...ROUTE.slice(0, 3), { x: 2400, y: 1000 }]);
    const result = snapToCourse(stoppedEarly, COURSE);
    expect("track" in result && result.shortOfFinishM).toBeCloseTo(400, 0);
    expect("track" in result && snapToCourse(trackAlong(ROUTE), COURSE)).toMatchObject({ shortOfFinishM: 0 });
  });

  it("can end the course where the watch stopped, for a finish that has moved", () => {
    const stoppedEarly = trackAlong([...ROUTE.slice(0, 3), { x: 2400, y: 1000 }]);
    const course = courseEndingWhereRunStopped(stoppedEarly, COURSE);
    expect(course.points[course.points.length - 1].distanceM).toBeCloseTo(4600, 0);
    expect(snapToCourse(stoppedEarly, course)).toMatchObject({ shortOfFinishM: 0 });
  });

  it("refuses a run that starts somewhere else", () => {
    const elsewhere = trackAlong(ROUTE.map(({ x, y }) => ({ x: x + 5000, y })));
    expect(snapToCourse(elsewhere, COURSE)).toEqual({ problem: expect.objectContaining({ reason: "different-start" }) });
  });

  it("refuses a run that covers only part of the course", () => {
    const shortRun = trackAlong(ROUTE.slice(0, 2));
    expect(snapToCourse(shortRun, COURSE)).toEqual({ problem: expect.objectContaining({ reason: "partial-course" }) });
  });
});

const RVM_HALF_COURSE = "fixtures/courses/RVM half.gpx";
const RACES = ["RVM Half 2026.fit", "RVM 2025.fit", "Victoria Half 1:28:56 PB.fit"];
const SQUAMISH = "Squamish_2023_50K.fit";
const OFFICIAL_HALF_M = 21097.5;

// Race and course files are personal and not committed, so these run only where the files exist.
const haveFixtures = [RVM_HALF_COURSE, ...RACES.map((name) => `fixtures/${name}`)].every((path) => existsSync(path));

describe.skipIf(!haveFixtures)("snapping the Victoria halves onto the course file", () => {
  const loadTrack = (fileName: string) => {
    const bytes = readFileSync(`fixtures/${fileName}`);
    return parseTrackFile(fileName, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer).track;
  };
  const course = haveFixtures
    ? stretchCourse(parseCourseGpx(readFileSync(RVM_HALF_COURSE, "utf8"), "course"), OFFICIAL_HALF_M)
    : COURSE;

  for (const raceName of RACES) {
    it(`gives ${raceName} the official distance and plausible km splits`, () => {
      const recorded = loadTrack(raceName);
      const track = snapped(snapToCourse(recorded, course));
      const analysis = analyzeRace(track, detectRaceType(track), "watch");
      const watchAnalysis = analyzeRace(recorded, detectRaceType(recorded), "watch");

      expect(analysis.totalDistanceM).toBeCloseTo(OFFICIAL_HALF_M, 0);
      expect(Math.abs(analysis.totalSec - watchAnalysis.totalSec)).toBeLessThan(15);
      for (const split of analysis.splits) {
        expect(split.paceSecPerKm, split.label).toBeGreaterThan(150);
        expect(split.paceSecPerKm, split.label).toBeLessThan(480);
      }
    });
  }

  it.skipIf(!existsSync(`fixtures/${SQUAMISH}`))("refuses the Squamish 50k", () => {
    expect("problem" in snapToCourse(loadTrack(SQUAMISH), course)).toBe(true);
  });
});
