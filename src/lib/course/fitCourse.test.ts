// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { trackAlong, type RoutePoint } from "@/lib/compare/testRoutes";
import { finishedWhereRunStopped, fitCourse, NO_COURSE, readCourse, withPick } from "./fitCourse";

/** 5 km: east 3 km, north 2 km. */
const ROUTE: RoutePoint[] = [
  { x: 0, y: 0 },
  { x: 3000, y: 0 },
  { x: 3000, y: 2000 },
];
const run = trackAlong(ROUTE);

function gpxAlong(waypoints: RoutePoint[], stepM = 50): string {
  const points = trackAlong(waypoints, { stepM }).map(({ lat, lon }) => `<trkpt lat="${lat}" lon="${lon}"></trkpt>`);
  return `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points.join("")}</trkseg></trk></gpx>`;
}

function courseFrom(gpxText: string) {
  const pick = readCourse(run, gpxText, "Test course");
  if ("problem" in pick) throw new Error(pick.problem);
  return pick.course;
}

describe("readCourse", () => {
  it("takes a course the run followed, named after its file", () => {
    expect(courseFrom(gpxAlong(ROUTE)).name).toBe("Test course");
  });

  it("refuses a course somewhere else, saying why", () => {
    const pick = readCourse(run, gpxAlong(ROUTE.map(({ x, y }) => ({ x: x + 20_000, y }))), "Far away");

    expect(pick).toEqual({ problem: "Far away starts 20.0 km from where this run started." });
  });

  it("refuses a file that isn't a course", () => {
    expect(readCourse(run, "not a gpx", "Broken")).toHaveProperty("problem");
  });
});

describe("withPick", () => {
  it("keeps the course in use when the next one is refused", () => {
    const course = courseFrom(gpxAlong(ROUTE));
    const chosen = withPick(NO_COURSE, { course });
    const refused = withPick(chosen, { problem: "No good" });

    expect(refused).toMatchObject({ loadedCourse: course, problem: "No good" });
    expect(withPick(refused, { course }).problem).toBeNull();
  });
});

describe("fitCourse", () => {
  it("stretches the course to the official distance and snaps the run onto it", () => {
    // Drawn 1% short of 5 km, within what drawing error explains.
    const { course, snap } = fitCourse(run, "5k", courseFrom(gpxAlong([ROUTE[0], ROUTE[1], { x: 3000, y: 1950 }])));

    expect(course.points.at(-1)!.distanceM).toBeCloseTo(5000, 6);
    expect(snap!.track.at(-1)!.distanceM).toBeCloseTo(5000, -1);
  });
});

describe("finishedWhereRunStopped", () => {
  it("cuts the course at the run's end and stops calling it the library's", () => {
    const course = { ...courseFrom(gpxAlong([...ROUTE, { x: 2700, y: 2000 }])), libraryId: "test" };
    const { loadedCourse } = finishedWhereRunStopped(withPick(NO_COURSE, { course }), run);

    expect(loadedCourse!.points.at(-1)!.distanceM).toBeCloseTo(5000, -1);
    expect(loadedCourse!.libraryId).toBeUndefined();
  });
});
