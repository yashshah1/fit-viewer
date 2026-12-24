// @vitest-environment happy-dom
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TrackParseError } from "@/lib/parse/buildTrack";
import { parseCourseGpx, stretchCourse } from "./parseCourseGpx";

// 0.01 degrees of latitude is about 1112 m anywhere on Earth.
const ONE_HUNDREDTH_DEGREE_M = 1112;
const RVM_HALF_COURSE = "fixtures/courses/RVM half.gpx";

function courseGpx(body: string, metadata = ""): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">${metadata}${body}</gpx>`;
}

const STRAIGHT_TRACK = courseGpx(`
  <trk><name>Test course</name><trkseg>
    <trkpt lat="42.00" lon="-71.00"></trkpt>
    <trkpt lat="42.01" lon="-71.00"></trkpt>
    <trkpt lat="42.02" lon="-71.00"></trkpt>
  </trkseg></trk>`);

describe("parseCourseGpx", () => {
  it("measures distance along a course without timestamps", () => {
    const course = parseCourseGpx(STRAIGHT_TRACK, "file");

    expect(course.name).toBe("Test course");
    expect(course.points.map((point) => point.elapsedSec)).toEqual([0, 0, 0]);
    expect(course.points[1].distanceM).toBeCloseTo(ONE_HUNDREDTH_DEGREE_M, 0);
    expect(course.points[2]).toMatchObject({ lat: 42.02, lon: -71.0 });
  });

  it("reads route points when the file has no track", () => {
    const route = courseGpx(`<rte><rtept lat="42.00" lon="-71.00"></rtept><rtept lat="42.01" lon="-71.00"></rtept></rte>`);
    expect(parseCourseGpx(route, "file").points).toHaveLength(2);
  });

  it("keeps the course's elevation when the file has it", () => {
    const hilly = courseGpx(`
      <trk><trkseg><trkpt lat="42.00" lon="-71.00"><ele>12.5</ele></trkpt><trkpt lat="42.01" lon="-71.00"></trkpt></trkseg></trk>`);
    expect(parseCourseGpx(hilly, "file").points.map((point) => point.altitudeM)).toEqual([12.5, undefined]);
  });

  it("drops a point repeated where two segments join", () => {
    const repeated = courseGpx(`
      <trk><trkseg><trkpt lat="42.00" lon="-71.00"></trkpt><trkpt lat="42.01" lon="-71.00"></trkpt></trkseg>
      <trkseg><trkpt lat="42.01" lon="-71.00"></trkpt><trkpt lat="42.02" lon="-71.00"></trkpt></trkseg></trk>`);
    expect(parseCourseGpx(repeated, "file").points).toHaveLength(3);
  });

  it("stretches a course within 3% of the official distance to finish exactly on it", () => {
    const officialDistanceM = 2 * ONE_HUNDREDTH_DEGREE_M * 1.02;
    const { points } = stretchCourse(parseCourseGpx(STRAIGHT_TRACK, "file"), officialDistanceM);
    expect(points[2].distanceM).toBeCloseTo(officialDistanceM, 6);
  });

  it("leaves a course far from the official distance as drawn", () => {
    const { points } = stretchCourse(parseCourseGpx(STRAIGHT_TRACK, "file"), 42195);
    expect(points[2].distanceM).toBeCloseTo(2 * ONE_HUNDREDTH_DEGREE_M, 0);
  });

  it("names the course after the file when the GPX has no name", () => {
    const unnamed = courseGpx(`<trk><trkseg><trkpt lat="42.00" lon="-71.00"></trkpt><trkpt lat="42.01" lon="-71.00"></trkpt></trkseg></trk>`);
    expect(parseCourseGpx(unnamed, "my course").name).toBe("my course");
  });

  it("rejects a file without a course line", () => {
    expect(() => parseCourseGpx(courseGpx(`<trk><trkseg><trkpt lat="42.00" lon="-71.00"></trkpt></trkseg></trk>`), "f")).toThrow(
      TrackParseError,
    );
    expect(() => parseCourseGpx("<kml></kml>", "f")).toThrow(TrackParseError);
  });

  // Course files are personal and not committed, so this runs only where the file exists.
  it.runIf(existsSync(RVM_HALF_COURSE))("reads a RideWithGPS export and stretches it to the half-marathon distance", () => {
    const { name, points } = stretchCourse(parseCourseGpx(readFileSync(RVM_HALF_COURSE, "utf8"), "file"), 21097.5);
    expect(name).toBe("VM 2022 Half Marathon");
    expect(points[points.length - 1].distanceM).toBeCloseTo(21097.5, 6);
  });
});
