import type { DistanceMode, RaceType } from "@/lib/analysis/analyzeRace";
import type { DistanceRange } from "@/lib/analysis/selection";

/** What the URL hash remembers about the open race, so a reload can restore the same view. */
export type ViewState = {
  raceType?: RaceType;
  distanceMode?: DistanceMode;
  selection?: DistanceRange;
  isZoomed?: boolean;
  /** The library course the race is measured along; an uploaded course can't be fetched again. */
  courseId?: string;
  /** The library course the compared race is measured along, which can differ from this race's. */
  comparisonCourseId?: string;
};

const RACE_TYPES: RaceType[] = ["5k", "10k", "half", "full", "track-5000", "beer-mile", "trail"];
const DISTANCE_MODES: DistanceMode[] = ["watch", "official", "course"];
const COURSE_ID = /^[a-z0-9-]+$/;

export function encodeViewState({ raceType, distanceMode, selection, isZoomed, courseId, comparisonCourseId }: ViewState): string {
  const params = new URLSearchParams();
  if (raceType) params.set("type", raceType);
  if (distanceMode) params.set("mode", distanceMode);
  if (selection) params.set("sel", `${Math.round(selection.startDistanceM)}-${Math.round(selection.endDistanceM)}`);
  if (selection && isZoomed) params.set("zoom", "1");
  if (courseId) params.set("course", courseId);
  if (comparisonCourseId) params.set("compareCourse", comparisonCourseId);
  return params.toString();
}

/** Ignores anything malformed rather than failing, since the hash can be edited by hand. */
export function decodeViewState(hash: string): ViewState {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const raceType = RACE_TYPES.find((type) => type === params.get("type"));
  const distanceMode = DISTANCE_MODES.find((mode) => mode === params.get("mode"));
  const [startDistanceM, endDistanceM] = (params.get("sel") ?? "").split("-").map(Number);
  const hasSelection = Number.isFinite(startDistanceM) && Number.isFinite(endDistanceM) && endDistanceM > startDistanceM;
  const courseId = params.get("course") ?? "";
  const comparisonCourseId = params.get("compareCourse") ?? "";
  return {
    raceType,
    distanceMode,
    selection: hasSelection ? { startDistanceM, endDistanceM } : undefined,
    isZoomed: hasSelection && params.get("zoom") === "1",
    courseId: COURSE_ID.test(courseId) ? courseId : undefined,
    comparisonCourseId: COURSE_ID.test(comparisonCourseId) ? comparisonCourseId : undefined,
  };
}
