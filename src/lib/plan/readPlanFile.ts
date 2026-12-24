import { parseCourseGpx, type CourseRoute } from "@/lib/course/parseCourseGpx";
import { raceNameFromFile, type LoadedRace } from "@/lib/loadedRace";
import { isCourseFile, readGpxDocument } from "@/lib/parse/gpxDocument";
import { parseTrackFile } from "@/lib/parse/parseTrackFile";

export type PlanSource = { kind: "race"; race: LoadedRace } | { kind: "course"; course: CourseRoute };

/** A GPX without times is a course to plan from scratch; anything else is an effort to improve on. */
export function readPlanFile(fileName: string, fileBytes: ArrayBuffer): PlanSource {
  const name = raceNameFromFile(fileName);
  if (/\.gpx$/i.test(fileName)) {
    const gpxText = new TextDecoder().decode(fileBytes);
    if (isCourseFile(readGpxDocument(gpxText))) return { kind: "course", course: parseCourseGpx(gpxText, name) };
  }
  return { kind: "race", race: { ...parseTrackFile(fileName, fileBytes), name } };
}
