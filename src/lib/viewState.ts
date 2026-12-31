import type { DistanceMode, RaceType } from "@/lib/analysis/analyzeRace";
import type { DistanceRange } from "@/lib/analysis/selection";
import { ROUTE_MODES, type RouteMode } from "@/lib/compare/entrant";

/** What the URL hash remembers about the open race, so a reload can restore the same view. */
export type ViewState = {
  raceType?: RaceType;
  distanceMode?: DistanceMode;
  selection?: DistanceRange;
  isZoomed?: boolean;
  /** The library course the race is measured along; an uploaded course can't be fetched again. */
  courseId?: string;
  /** How each compared race was set up, by Strava activity id. */
  compared?: Record<string, ComparedView>;
};

export type ComparedView = {
  /** The library course it's measured along, which can differ from the open race's. */
  courseId?: string;
  /** What the user chose when its route didn't simply match, so a reload doesn't ask again. */
  routeMode?: RouteMode;
};

/** Links from when only one race could be compared give its course without saying whose it is. */
export const ANY_COMPARED_RACE = "any";

const RACE_TYPES: RaceType[] = ["5k", "10k", "half", "full", "track-5000", "beer-mile", "trail"];
const DISTANCE_MODES: DistanceMode[] = ["watch", "official", "course"];
const COURSE_ID = /^[a-z0-9-]+$/;

export function encodeViewState({ raceType, distanceMode, selection, isZoomed, courseId, compared = {} }: ViewState): string {
  const params = new URLSearchParams();
  if (raceType) params.set("type", raceType);
  if (distanceMode) params.set("mode", distanceMode);
  if (selection) params.set("sel", `${Math.round(selection.startDistanceM)}-${Math.round(selection.endDistanceM)}`);
  if (selection && isZoomed) params.set("zoom", "1");
  if (courseId) params.set("course", courseId);
  const settings = Object.entries(compared);
  const courses = settings.flatMap(([id, view]) => (view.courseId ? [`${id}:${view.courseId}`] : []));
  const routeModes = settings.flatMap(([id, view]) => (view.routeMode ? [`${id}:${view.routeMode}`] : []));
  if (courses.length > 0) params.set("compareCourse", courses.join());
  if (routeModes.length > 0) params.set("compareAs", routeModes.join());
  return readableParams(params);
}

/** Commas and colons are allowed in a query or hash, and lists are easier to read with them left alone. */
export function readableParams(params: URLSearchParams): string {
  return params.toString().replaceAll("%2C", ",").replaceAll("%3A", ":");
}

/** Ignores anything malformed rather than failing, since the hash can be edited by hand. */
export function decodeViewState(hash: string): ViewState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const raceType = RACE_TYPES.find((type) => type === params.get("type"));
  const distanceMode = DISTANCE_MODES.find((mode) => mode === params.get("mode"));
  const [startDistanceM, endDistanceM] = (params.get("sel") ?? "").split("-").map(Number);
  const hasSelection = Number.isFinite(startDistanceM) && Number.isFinite(endDistanceM) && endDistanceM > startDistanceM;
  const courseId = params.get("course") ?? "";
  return {
    raceType,
    distanceMode,
    selection: hasSelection ? { startDistanceM, endDistanceM } : undefined,
    isZoomed: hasSelection && params.get("zoom") === "1",
    courseId: COURSE_ID.test(courseId) ? courseId : undefined,
    compared: decodeCompared(params),
  };
}

function decodeCompared(params: URLSearchParams): Record<string, ComparedView> {
  const compared: Record<string, ComparedView> = {};
  for (const [id, courseId] of settingsIn(params.get("compareCourse"))) {
    if (COURSE_ID.test(courseId)) compared[id] = { ...compared[id], courseId };
  }
  for (const [id, value] of settingsIn(params.get("compareAs"))) {
    const routeMode = ROUTE_MODES.find((mode) => mode === value);
    if (routeMode) compared[id] = { ...compared[id], routeMode };
  }
  return compared;
}

/** "12:boston,34:chicago" as pairs of activity id and value. */
function settingsIn(param: string | null): [id: string, value: string][] {
  return (param ?? "").split(",").map((setting) => {
    const [first, second] = setting.split(":");
    return second == null ? [ANY_COMPARED_RACE, first] : [first, second];
  });
}
