import { analyzeRace, detectRaceType, type RaceAnalysis, type RaceType } from "@/lib/analysis/analyzeRace";
import type { GradeProfile } from "@/lib/analysis/gap";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import type { DistanceRange } from "@/lib/analysis/selection";
import { cropRace } from "@/lib/cropRace";
import { fitCourse, NO_COURSE, type CourseChoice, type CourseFit } from "@/lib/course/fitCourse";
import type { CourseRoute } from "@/lib/course/parseCourseGpx";
import { snapToCourse } from "@/lib/course/snapToCourse";
import type { LoadedRace } from "@/lib/loadedRace";
import { reversedTrack } from "@/lib/reverseTrack";
import type { TrackPoint } from "@/lib/track";
import { formatDistance, type Units } from "@/lib/units";
import {
  alignmentNote,
  buildComparison,
  buildSharedStretchComparison,
  type Comparison,
  type ComparisonNames,
} from "./comparison";
import { cropToSharedStretch, rangeByTime, type SharedRoute, type SharedStretch } from "./crop";
import { ghostName, ghostTrack, type GhostPlan } from "./ghost";
import { isSameCourseBothWays } from "./projectOntoCourse";
import { freeColorVar, type RaceColorVar } from "./raceColors";
import { raceLabels } from "./raceLabels";
import { isReversedCourse } from "./reverse";

/** How to compare two races that share only part of their route: cropped to it, whole over just it, or as different courses. */
export type SharedRouteMode = "crop" | "shared" | "separate";

/** Every answer to how a race whose route doesn't simply match should be compared. */
export type RouteMode = "reverse" | SharedRouteMode;
export const ROUTE_MODES: readonly RouteMode[] = ["reverse", "crop", "shared", "separate"];

/** A race compared with the open one, and how. */
export type RaceEntrant = {
  kind: "race";
  id: string;
  colorVar: RaceColorVar;
  /** As loaded; `entrantRace` crops it when `shared` says to. */
  race: LoadedRace;
  /** It ran this course the other way round, so it's played backwards to line up. */
  isReversed: boolean;
  /** Set when it shares only part of the open race's route, so the user can switch how that's handled. */
  shared: { route: SharedRoute; mode: SharedRouteMode } | null;
  /** Its own course, which may differ from the open race's: a friend's race in another city. */
  courseChoice: CourseChoice;
};

export type GhostEntrant = { kind: "ghost"; id: "ghost"; colorVar: RaceColorVar; plan: GhostPlan };

/** Whatever the open race is compared with. */
export type Entrant = RaceEntrant | GhostEntrant;

/** An entrant before it joins the others, which is when it gets a colour. */
export type NewEntrant = Omit<RaceEntrant, "colorVar"> | Omit<GhostEntrant, "colorVar">;

export function newRaceEntrant(race: LoadedRace, how: Partial<Pick<RaceEntrant, "isReversed" | "shared">> = {}): NewEntrant {
  const id = String(race.stravaActivityId ?? `${race.name}@${race.startMs}`);
  return { kind: "race", id, race, isReversed: false, shared: null, courseChoice: NO_COURSE, ...how };
}

/** The entrant a race becomes, compared as `mode` says where its route needs one; null while that's still to be asked. */
export function entrantFor(race: LoadedRace, match: RouteMatch, mode?: RouteMode): NewEntrant | null {
  if (match.kind === "direct") return newRaceEntrant(race);
  if (match.kind === "reverse") return mode ? newRaceEntrant(race, { isReversed: mode === "reverse" }) : null;
  return mode && mode !== "reverse" ? newRaceEntrant(race, { shared: { route: match.route, mode } }) : null;
}

/** What the user chose for an entrant whose route didn't simply match, for a link to remember. */
export function routeModeOf({ isReversed, shared }: RaceEntrant): RouteMode | undefined {
  return isReversed ? "reverse" : shared?.mode;
}

/**
 * Adds an entrant, or replaces the one it already is, such as a race compared another way. Entrants already
 * in keep their colours, and one too many is left out.
 */
export function withEntrant(entrants: Entrant[], entrant: NewEntrant): Entrant[] {
  const existing = entrants.find(({ id }) => id === entrant.id);
  const colorVar = existing?.colorVar ?? freeColorVar(entrants.map((other) => other.colorVar));
  if (!colorVar) return entrants;
  const entered: Entrant = { ...entrant, colorVar };
  const all = existing ? entrants.map((other) => (other === existing ? entered : other)) : [...entrants, entered];
  return all.length > 1 ? all.map(keepingReferenceWhole) : all;
}

/** Cropping the open race would change it for every entrant, so beside others one is compared over the shared stretch instead. */
function keepingReferenceWhole(entrant: Entrant): Entrant {
  if (entrant.kind === "ghost" || entrant.shared?.mode !== "crop" || !entrant.shared.route.reference) return entrant;
  return { ...entrant, shared: { ...entrant.shared, mode: "shared" }, courseChoice: NO_COURSE };
}

/** The stretch the open race is cropped to so it matches a shorter race it's compared with; null shows it whole. */
export function referenceCrop(entrants: Entrant[]): DistanceRange | null {
  const [entrant] = entrants;
  return entrants.length === 1 && entrant.kind === "race" && entrant.shared?.mode === "crop" ? entrant.shared.route.reference : null;
}

export type EntrantLabels = { referenceLabel: string; labelById: Map<string, string> };

/** Labels the user gave, by entrant id; the open race's is under `OPEN_RACE_ID`. */
export type OwnLabels = Record<string, string | undefined>;
export const OPEN_RACE_ID = "open";

/** The short names that tell the open race and everything it's compared with apart; the user's own win. */
export function entrantLabels(reference: LoadedRace, entrants: Entrant[], ownLabels: OwnLabels = {}): EntrantLabels {
  const races = entrants.filter((entrant) => entrant.kind === "race");
  const [referenceLabel, ...labels] = raceLabels([reference, ...races.map(({ race }) => race)]);
  return {
    referenceLabel: ownLabels[OPEN_RACE_ID] || (races.length > 0 ? referenceLabel : "You"),
    labelById: new Map([...races.map(({ id }, index) => [id, ownLabels[id] || labels[index]] as const), ["ghost", "Ghost"]]),
  };
}

/** An entrant's race as it's compared: cropped if asked, and snapped onto the course picked for it. */
export type EntrantRace = { race: LoadedRace; raceType: RaceType; courseFit: CourseFit | null };

/** Entrants never change in place, so each one's race only needs working out once however often it's drawn. */
const entrantRaces = new WeakMap<RaceEntrant, EntrantRace>();

export function entrantRace(entrant: RaceEntrant): EntrantRace {
  const known = entrantRaces.get(entrant);
  if (known) return known;
  const { shared, courseChoice } = entrant;
  const race = shared?.mode === "crop" && shared.route.comparison ? cropRace(entrant.race, shared.route.comparison) : entrant.race;
  const raceType = detectRaceType(race.track);
  const courseFit = courseChoice.loadedCourse && fitCourse(race.track, raceType, courseChoice.loadedCourse);
  const worked = { race, raceType, courseFit };
  entrantRaces.set(entrant, worked);
  return worked;
}

/** The race everything is compared with; `course` is set while it's measured along one. */
export type ReferenceRace = { race: LoadedRace; analysis: Pick<RaceAnalysis, "measuredTrack" | "profile">; course: CourseRoute | null };

/** A comparison with whose it is, for views that draw several. */
export type EntrantComparison = Comparison & { id: string; colorVar: RaceColorVar };

/** The last comparison made for each entrant, so adding or removing one doesn't line all the others up again. */
const lastComparisons = new WeakMap<Entrant, { reference: ReferenceRace; comparison: EntrantComparison }>();

/** `reference` has to be the same object while nothing about the open race changes, or every entrant is lined up again. */
export function compareEntrant(reference: ReferenceRace, entrant: Entrant, { referenceLabel, labelById }: EntrantLabels): EntrantComparison {
  const label = labelById.get(entrant.id) ?? "";
  const last = lastComparisons.get(entrant);
  if (last?.reference === reference && last.comparison.label === label && last.comparison.referenceLabel === referenceLabel) return last.comparison;
  const comparison = { ...lineUp(reference, entrant, { label, referenceLabel }), id: entrant.id, colorVar: entrant.colorVar };
  lastComparisons.set(entrant, { reference, comparison });
  return comparison;
}

type Labels = Pick<ComparisonNames, "label" | "referenceLabel">;

function lineUp({ race: reference, analysis, course }: ReferenceRace, entrant: Entrant, labels: Labels): Comparison {
  if (entrant.kind === "ghost") return buildGhostComparison(analysis.measuredTrack, entrant.plan, analysis.profile, labels);
  const { race, courseFit } = entrantRace(entrant);
  const names = { ...labels, name: race.name };
  const ownCourseSnap = courseFit?.snap ? { courseName: courseFit.course.name, track: courseFit.snap.track } : null;
  if (entrant.shared?.mode === "shared") {
    return buildSharedRaceComparison(analysis.measuredTrack, reference.track, race, names, entrant.shared.route.shared, ownCourseSnap);
  }
  const comparison = buildRaceComparison(analysis.measuredTrack, race, names, course, entrant.isReversed, ownCourseSnap);
  return entrant.shared?.mode === "crop" ? withCropNote(comparison) : comparison;
}

/** How another race's route relates to the open race's. Anything but "direct" needs the user to say how to compare them. */
export type RouteMatch = { kind: "direct" } | { kind: "reverse" } | { kind: "shared"; route: SharedRoute };

/** "direct" covers both the same course and two that have nothing in common, which are compared as different courses. */
export function matchRoutes(reference: TrackPoint[], other: TrackPoint[]): RouteMatch {
  if (isSameCourseBothWays(reference, other)) return { kind: "direct" };
  // Only worth cropping for if it isn't simply this course run the other way.
  if (isReversedCourse(reference, other)) return { kind: "reverse" };
  const route = cropToSharedStretch(reference, other);
  return route ? { kind: "shared", route } : { kind: "direct" };
}

/** The compared race snapped onto a course of its own, picked for it rather than for this race. */
export type OwnCourseSnap = { courseName: string; track: TrackPoint[] };

/**
 * On this race's course both races are snapped onto the same line, so their distances already agree and lining
 * up by distance is exact. A race on another course can be snapped onto its own; failing that, it's lined up by
 * GPS position or watch distance against this race.
 */
export function buildRaceComparison(
  reference: TrackPoint[],
  race: LoadedRace,
  names: ComparisonNames,
  course: CourseRoute | null,
  isReversed: boolean,
  ownCourseSnap: OwnCourseSnap | null,
): Comparison {
  if (isReversed) {
    // Played backwards, it runs this race's direction, so everything below lines it up as usual.
    const reversedNames = { ...names, name: `${names.name} (reversed)` };
    const comparison = buildRaceComparison(reference, { ...race, track: reversedTrack(race.track) }, reversedNames, course, false, null);
    return { ...comparison, note: `Reversed to run this race's direction. ${noteFor(comparison)}` };
  }
  const snapped = course && snapToCourse(race.track, course);
  if (course && snapped && "track" in snapped) {
    const comparison = buildComparison(reference, trackAlongCourse(snapped.track), names, "distance");
    return { ...comparison, note: `Both measured along ${course.name}` };
  }
  if (ownCourseSnap) {
    const comparison = buildComparison(reference, trackAlongCourse(ownCourseSnap.track), names);
    const note = course
      ? `Each measured along its own course: ${course.name} and ${ownCourseSnap.courseName}`
      : `${names.name} measured along ${ownCourseSnap.courseName}. ${noteFor(comparison)}`;
    return { ...comparison, note };
  }
  const comparison = buildComparison(reference, watchTrack(race.track), names);
  return course ? { ...comparison, note: `${names.name} doesn't fit ${course.name}. ${noteFor(comparison)}` } : comparison;
}

/**
 * Both races whole, compared over the stretch of route they shared. `shared` was found on each race as loaded,
 * so it's moved by clock time onto the tracks being compared, which may be trimmed, scaled or snapped onto a course.
 */
export function buildSharedRaceComparison(
  reference: TrackPoint[],
  loadedReference: TrackPoint[],
  race: LoadedRace,
  names: ComparisonNames,
  shared: SharedStretch,
  ownCourseSnap: OwnCourseSnap | null,
): Comparison {
  const otherTrack = ownCourseSnap ? trackAlongCourse(ownCourseSnap.track) : watchTrack(race.track);
  const comparison = buildSharedStretchComparison(
    reference,
    otherTrack,
    { reference: rangeByTime(loadedReference, shared.reference, reference), comparison: rangeByTime(race.track, shared.comparison, otherTrack) },
    names,
  );
  return { ...comparison, note: "Shared stretch only: lined up by GPS position, timed from where the routes meet" };
}

/** The ghost runs this race's own course, so lining up by distance is exact. */
export function buildGhostComparison(reference: TrackPoint[], plan: GhostPlan, profile: GradeProfile | null, labels: Labels): Comparison {
  const names = { ...labels, name: ghostName(plan) };
  const comparison = buildComparison(reference, ghostTrack(reference, plan, profile), names, "distance");
  return { ...comparison, note: "Runs this race's course at the planned pace" };
}

/** Says the races were cropped, ahead of how they were lined up. */
export function withCropNote(comparison: Comparison): Comparison {
  return { ...comparison, note: `Cropped to the stretch both races ran. ${noteFor(comparison)}` };
}

/** Each race's time under its short label, usually its year; `scope` says over what, "overall" or a shared stretch. */
export type ComparisonTotals = { referenceLabel: string; referenceSec: number; label: string; otherSec: number; scope: string };

/**
 * Each race's time over what was compared: the whole race, or just the stretch of route both ran. The other race's
 * follows from the gap where the comparison ends, which is timed the same way as this race. Null when nothing lined up.
 */
export function comparisonTotals(comparison: Comparison, reference: TrackPoint[], totalSec: number, units: Units): ComparisonTotals | null {
  const lastDelta = comparison.delta.at(-1);
  if (!lastDelta) return null;
  const { referenceLabel, label, sharedRange } = comparison;
  if (!sharedRange) return { referenceLabel, referenceSec: totalSec, label, otherSec: totalSec + lastDelta.deltaSec, scope: "overall" };
  const { startDistanceM, endDistanceM } = sharedRange;
  const referenceSec = timeAtDistance(reference, endDistanceM) - timeAtDistance(reference, startDistanceM);
  const scope = `over the shared ${formatDistance(endDistanceM - startDistanceM, units)} ${units}`;
  return { referenceLabel, referenceSec, label, otherSec: referenceSec + lastDelta.deltaSec, scope };
}

const noteFor = (comparison: Comparison) => comparison.note ?? alignmentNote(comparison.alignment);

const watchTrack = (track: TrackPoint[]) => analyzeRace(track, detectRaceType(track), "watch").measuredTrack;

/** `track` is already snapped onto a course, so its distances are course distances. */
const trackAlongCourse = (track: TrackPoint[]) => analyzeRace(track, detectRaceType(track), "course").measuredTrack;
