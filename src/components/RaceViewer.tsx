"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { analyzeRace, detectRaceType, isTrackRace, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import type { BeerMile } from "@/lib/analysis/beerMile";
import type { Halves } from "@/lib/analysis/halves";
import type { Segment } from "@/lib/analysis/segment";
import { withStats } from "@/lib/analysis/segmentStats";
import { selectionSegment, type DistanceRange } from "@/lib/analysis/selection";
import { stopSegments } from "@/lib/analysis/stops";
import { isTrackSplitName, TRACK_SPLIT_NAMES, trackSplits, type TrackSplitName } from "@/lib/analysis/unitSplits";
import { BEER_MILE_STEP_SEC, beerMileChartSamples, CHART_STEP_M, chartSamples, clockSamples, raceClockTimes, smoothSamples } from "@/lib/chart/chartSamples";
import { beerMileAxis, distanceAxis, raceClockAxis, type RacePoint } from "@/lib/chart/chartAxis";
import { formatDuration } from "@/lib/format";
import { formatDistance, isUnits, type PaceUnit, type Units } from "@/lib/units";
import { raceNameFromFile, type LoadedRace } from "@/lib/loadedRace";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import { fetchStravaRace, parseActivityId, stravaLoadError, type LoadError } from "@/lib/strava/fetchRace";
import type { Position } from "@/lib/geo";
import type { ParsedRace, TrackPoint } from "@/lib/track";
import { decodeViewState, encodeViewState } from "@/lib/viewState";
import {
  alignmentNote,
  buildComparison,
  buildSharedStretchComparison,
  comparisonHalvesDiffSec,
  type Comparison,
  type ComparisonNames,
} from "@/lib/compare/comparison";
import { matchStops } from "@/lib/compare/matchStops";
import { comparisonCursorPosition, sameTimeComparison, type CompareBy } from "@/lib/compare/sameTime";
import { raceLabels } from "@/lib/compare/raceLabels";
import { ghostTrack, type GhostPlan } from "@/lib/compare/ghost";
import { cropToSharedStretch, rangeByTime, type SharedRoute, type SharedStretch } from "@/lib/compare/crop";
import { timeAtDistance } from "@/lib/analysis/interpolate";
import { isSameCourseBothWays } from "@/lib/compare/projectOntoCourse";
import { isReversedCourse } from "@/lib/compare/reverse";
import { cropRace } from "@/lib/cropRace";
import { reversedTrack } from "@/lib/reverseTrack";
import type { LibraryCourseListing } from "@/lib/course/courseLibrary";
import { watchDistanceError } from "@/lib/course/courseSuggestion";
import type { CourseRoute } from "@/lib/course/parseCourseGpx";
import { snapToCourse } from "@/lib/course/snapToCourse";
import { zoomedRange, ZOOM_STEP } from "@/lib/chart/zoom";
import { ChartToolbar } from "./ChartToolbar";
import { ComparisonModeSelect, sharedRouteModeOptions, type ModeOption, type SharedRouteMode } from "./ComparisonModeSelect";
import { ComparisonPicker, type ComparisonTotals } from "./ComparisonPicker";
import { GhostControls, ghostName } from "./GhostControls";
import { PANEL_LABELS, RaceChart, type ChartStyle, type PanelKey } from "./RaceChart";
import { RaceControls, SegmentedControl } from "./RaceControls";
import { RaceWeather } from "./RaceWeather";
import { BeerSummary, HalvesSummary, LapSpreadSummary, type HalvesSplit } from "./HalvesSummary";
import { DEFAULT_COLUMN_ORDER, SegmentTable, type ColumnKey, type SegmentTab } from "./SegmentTable";
import { ShortcutHelp } from "./ShortcutHelp";
import { Cockpit } from "./Cockpit";
import { CourseNotice } from "./CourseNotice";
import { CourseName, CourseStatus } from "./CourseStatus";
import { Dialog } from "./Dialog";
import { ConnectWithStrava, StartChooser } from "./StartChooser";
import { StartScreen } from "./StartScreen";
import { StravaCompareDialog } from "./StravaCompareDialog";
import { useStravaAthlete } from "./useStravaAthlete";
import { GaitSummary, TerrainHrZones } from "./TrailSummary";
import { setPlanSource } from "./plan/planSource";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useRaceCourse } from "./useRaceCourse";
import { useStoredState } from "./useStoredState";

// Leaflet reads `window` when imported, so the map can only render in the browser.
const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse rounded-lg bg-zinc-100 lg:h-[560px] dark:bg-zinc-900" />,
});

const SMOOTHING_WINDOW_M = 100;
const TERRAIN_COLUMNS: ColumnKey[] = ["distance", "elevation", "grade", "pace", "gap", "heartRate", "power", "cadence", "verticalRate", "stepLength", "groundContact", "calories"];
const SMOOTHING_RADIUS = Math.round(SMOOTHING_WINDOW_M / CHART_STEP_M / 2);
/** A beer mile is charted on a time grid; 100 m takes about 25 s at its pace. */
const BEER_MILE_SMOOTHING_RADIUS = Math.round(25 / BEER_MILE_STEP_SEC / 2);

/**
 * A stop covers only a few metres, so timing the other race over the same metres says nothing.
 * Instead each stop is paired with the other race's stop at the same place, usually the same aid station.
 */
function stopsTab(stops: Segment[], comparison: Comparison | null, units: Units): SegmentTab {
  if (!comparison) return { id: "stops", label: "Stops", segments: stops };
  const { segments, times } = matchStops(stops, stopSegments(comparison.aligned, units));
  return { id: "stops", label: "Stops", segments, comparisonTimes: times };
}

/** The comparison's finish time follows from the gap at the finish, which is timed the same way as this race. */
/** Each race's time over what was compared: the whole race, or just the stretch of route both ran. */
function comparisonTotals(comparison: Comparison, reference: TrackPoint[], totalSec: number, units: Units): ComparisonTotals {
  const behindAtFinishSec = comparison.delta[comparison.delta.length - 1].deltaSec;
  const range = comparison.sharedRange;
  const referenceSec = range ? timeAtDistance(reference, range.endDistanceM) - timeAtDistance(reference, range.startDistanceM) : totalSec;
  const scope = range ? `over the shared ${formatDistance(range.endDistanceM - range.startDistanceM, units)} ${units}` : "overall";
  return { referenceLabel: comparison.referenceLabel, referenceSec, label: comparison.label, otherSec: referenceSec + behindAtFinishSec, scope };
}

/** The compared race snapped onto a course of its own, picked for it rather than for this race. */
type OwnCourseSnap = { courseName: string; track: TrackPoint[] };

/**
 * On this race's course both races are snapped onto the same line, so their distances already agree and lining
 * up by distance is exact. A race on another course can be snapped onto its own; failing that, it's lined up by
 * GPS position or watch distance against this race.
 */
function buildRaceComparison(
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
    return { ...comparison, note: `Reversed to run this race's direction. ${comparison.note ?? alignmentNote(comparison.alignment)}` };
  }
  const snapped = course && snapToCourse(race.track, course);
  if (course && snapped && "track" in snapped) {
    const courseTrack = analyzeRace(snapped.track, detectRaceType(snapped.track), "course").measuredTrack;
    return { ...buildComparison(reference, courseTrack, names, "distance"), note: `Both measured along ${course.name}` };
  }
  if (ownCourseSnap) {
    const ownTrack = analyzeRace(ownCourseSnap.track, detectRaceType(ownCourseSnap.track), "course").measuredTrack;
    const comparison = buildComparison(reference, ownTrack, names);
    const note = course
      ? `Each measured along its own course: ${course.name} and ${ownCourseSnap.courseName}`
      : `${names.name} measured along ${ownCourseSnap.courseName}. ${alignmentNote(comparison.alignment)}`;
    return { ...comparison, note };
  }
  const comparison = buildComparison(reference, analyzeRace(race.track, detectRaceType(race.track), "watch").measuredTrack, names);
  return course ? { ...comparison, note: `${names.name} doesn't fit ${course.name}. ${alignmentNote(comparison.alignment)}` } : comparison;
}

/**
 * Both races whole, compared over the stretch of route they shared. `shared` was found on each race as loaded,
 * so it's moved by clock time onto the tracks being compared, which may be trimmed, scaled or snapped onto a course.
 */
function buildSharedRaceComparison(
  reference: TrackPoint[],
  loadedReference: TrackPoint[],
  race: LoadedRace,
  names: ComparisonNames,
  shared: SharedStretch,
  ownCourseSnap: OwnCourseSnap | null,
): Comparison {
  const otherTrack = ownCourseSnap
    ? analyzeRace(ownCourseSnap.track, detectRaceType(ownCourseSnap.track), "course").measuredTrack
    : analyzeRace(race.track, detectRaceType(race.track), "watch").measuredTrack;
  const comparison = buildSharedStretchComparison(
    reference,
    otherTrack,
    { reference: rangeByTime(loadedReference, shared.reference, reference), comparison: rangeByTime(race.track, shared.comparison, otherTrack) },
    names,
  );
  return { ...comparison, note: "Shared stretch only: lined up by GPS position, timed from where the routes meet" };
}

/** This race's split, and while comparing, the other race's over the same two halves, each marked with its chart colour. */
function halvesSplits(halves: Halves, comparison: Comparison | null): HalvesSplit[] {
  if (!comparison) return [{ diffSec: halves.diffSec }];
  const otherDiffSec = comparisonHalvesDiffSec(comparison, halves.first, halves.second);
  return [
    { diffSec: halves.diffSec, race: { label: comparison.referenceLabel, colorVar: "--chart-series" } },
    ...(otherDiffSec == null ? [] : [{ diffSec: otherDiffSec, race: { label: comparison.label, colorVar: "--chart-series-2" } }]),
  ];
}

/** A race on another course that would fit this one run the other way round, or that shares part of its route. */
type ComparisonSuggestion = { race: LoadedRace } & ({ kind: "reverse" } | { kind: "shared"; route: SharedRoute });

type ReverseMode = "reverse" | "separate";

const REVERSE_MODE_OPTIONS: ModeOption<ReverseMode>[] = [
  { mode: "reverse", label: "Compare it reversed" },
  { mode: "separate", label: "Compare as different courses" },
];

/**
 * Asks how to compare a race on another course that would fit reversed, or shares part of the route, rather
 * than choosing unasked. The first option is picked to start with; a shared route's mode can be changed later.
 */
function ComparisonSuggestionPrompt({
  suggestion,
  referenceName,
  units,
  onChoose,
}: {
  suggestion: ComparisonSuggestion;
  referenceName: string;
  units: Units;
  onChoose: (mode: ReverseMode | SharedRouteMode) => void;
}) {
  const { race } = suggestion;
  const options: ModeOption<ReverseMode | SharedRouteMode>[] =
    suggestion.kind === "reverse" ? REVERSE_MODE_OPTIONS : sharedRouteModeOptions(suggestion.route, referenceName, race.name);
  const [mode, setMode] = useState(options[0].mode);
  let message: ReactNode;
  if (suggestion.kind === "reverse") {
    message = (
      <>
        {race.name} doesn&apos;t match this course, but it looks like the same route run the other way round.{" "}
        <span className="font-semibold">How should they be compared?</span>
      </>
    );
  } else {
    const { reference, comparison, shared } = suggestion.route;
    const stretch = (range: DistanceRange) =>
      `${formatDistance(range.startDistanceM, units)}–${formatDistance(range.endDistanceM, units)} ${units}`;
    if (reference && comparison) {
      const sharedM = Math.min(reference.endDistanceM - reference.startDistanceM, comparison.endDistanceM - comparison.startDistanceM);
      message = (
        <>
          {referenceName} and {race.name} share {formatDistance(sharedM, units)} {units} of the same route, from{" "}
          {stretch(reference)} of {referenceName} and {stretch(comparison)} of {race.name}.{" "}
          <span className="font-semibold">How should they be compared?</span>
        </>
      );
    } else {
      const [shorterName, longerName, range] = comparison ? [referenceName, race.name, shared.comparison] : [race.name, referenceName, shared.reference];
      message = (
        <>
          {shorterName} looks like part of {longerName}: it covers {stretch(range)} of it.{" "}
          <span className="font-semibold">How should they be compared?</span>
        </>
      );
    }
  }
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <p className="min-w-0 flex-1 basis-64">{message}</p>
      <div className="flex min-w-0 flex-wrap gap-2">
        <ComparisonModeSelect
          options={options}
          mode={mode}
          onChange={setMode}
          label="How to compare"
          className="border-amber-400 bg-white dark:border-amber-600 dark:bg-amber-950"
        />
        <button
          type="button"
          onClick={() => onChoose(mode)}
          className="rounded-md bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
        >
          Compare
        </button>
      </div>
    </div>
  );
}

/** Matches a row to the selection; the two come from separate interpolations, so allow a few centimetres. */
function isSameRange(a: DistanceRange, b: DistanceRange): boolean {
  return Math.abs(a.startDistanceM - b.startDistanceM) < 0.5 && Math.abs(a.endDistanceM - b.endDistanceM) < 0.5;
}

function raceStart(track: TrackPoint[]): Position | null {
  const first = track.find((point) => point.lat != null && point.lon != null);
  return first ? { lat: first.lat!, lon: first.lon! } : null;
}

// Remounts the table and map, resetting their scroll and zoom, when a different race loads.
const raceKey = (race: LoadedRace) => String(race.stravaActivityId ?? race.name);

/** A track or a beer mile loop is flat, so grade and elevation only show the altimeter drifting. */
const FLAT_RACE_HIDDEN_COLUMNS: ColumnKey[] = ["gap", "elevation"];

/** Rows that cover the race end to end without overlapping, so each can be a bar. */

/** Drinking time counts only the beers the watch recorded, so a missed first beer is called out. */
function beerMileSummary({ drinkingSec, runningSec, isFirstBeerMissing }: BeerMile): string {
  const drinking = `drinking ${formatDuration(drinkingSec)}${isFirstBeerMissing ? " (beers 2–4)" : ""}`;
  return `${drinking} · running ${formatDuration(runningSec)}`;
}

/** The distance mode a newly loaded race opens in, carrying over the previous race's where it applies. */
function defaultDistanceMode(raceType: RaceType, previous: DistanceMode): DistanceMode {
  // Watch distance on a track drifts by a lap or more, so a track race opens measured in laps.
  // A beer mile does too, which also keeps GPS drift during the beers out of the laps.
  if (isTrackRace(raceType) || raceType === "beer-mile") return "official";
  // A trail race has no official distance to measure against.
  if (raceType === "trail" && previous === "official") return "watch";
  return previous;
}

const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const COMPARE_BY: readonly CompareBy[] = ["place", "time"];
const isCompareBy = (value: unknown): value is CompareBy => COMPARE_BY.some((option) => option === value);
const isChartStyle = (value: unknown): value is ChartStyle => value === "line" || value === "bars";
const isPanelKeys = (value: unknown): value is PanelKey[] =>
  Array.isArray(value) && value.every((key) => PANEL_LABELS.some((panel) => panel.key === key));

export function RaceViewer() {
  const [loadedRace, setLoadedRace] = useState<LoadedRace | null>(null);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [raceType, setRaceType] = useState<RaceType>("half");
  const [distanceMode, setDistanceMode] = useState<DistanceMode>("watch");
  const [hoveredSegmentId, setHoveredSegmentId] = useState<string | null>(null);
  /** The moment of the race under the chart's cursor, which the map marks too. */
  const [cursor, setCursor] = useState<RacePoint | null>(null);
  const [isChartSmoothed, setIsChartSmoothed] = useStoredState("smooth", false, isBoolean);
  const [units, setUnits] = useStoredState<Units>("units", "km", isUnits);
  // On a track the pace of each lap matters more than the swings within it, so track races start with bars.
  const [roadChartStyle, setRoadChartStyle] = useStoredState<ChartStyle>("chartStyle", "line", isChartStyle);
  const [trackChartStyle, setTrackChartStyle] = useStoredState<ChartStyle>("trackChartStyle", "bars", isChartStyle);
  const [trackSplitName, setTrackSplitName] = useStoredState<TrackSplitName>("trackSplit", "400 m", isTrackSplitName);
  const [isTableCollapsed, setIsTableCollapsed] = useState(false);
  /** Null shows the first tab, which differs between race types. */
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [selection, setSelection] = useState<DistanceRange | null>(null);
  const [zoomRange, setZoomRange] = useState<DistanceRange | null>(null);
  /** A table row the user clicked; the map frames it without zooming the chart. */
  const [mapFocusRange, setMapFocusRange] = useState<DistanceRange | null>(null);
  const [mapResetCount, setMapResetCount] = useState(0);
  // Form starts hidden because its two panels push the others off a laptop screen. The setting was renamed when
  // Form was added, since choices saved before then would have shown it.
  const [hiddenPanels, setHiddenPanels] = useStoredState<PanelKey[]>("hiddenChartPanels", ["form"], isPanelKeys);
  const [isShortcutHelpOpen, setIsShortcutHelpOpen] = useState(false);
  const [comparisonRace, setComparisonRace] = useState<LoadedRace | null>(null);
  /** The comparison race ran this course the other way round, so it's played backwards to line up. */
  const [isComparisonReversed, setIsComparisonReversed] = useState(false);
  /** Why the last race picked for comparison wasn't shown: unreadable, or not the same course. */
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  /**
   * A race refused as a different course that would fit reversed or cropped, waiting for the user to say
   * whether it should. Asked rather than assumed, so a wrong file isn't quietly flipped or trimmed.
   */
  const [comparisonSuggestion, setComparisonSuggestion] = useState<ComparisonSuggestion | null>(null);
  /**
   * A compared race that shares part of this one's route: the race as loaded, the shared route, and how the user
   * chose to compare them, which they can change while comparing.
   */
  const [sharedRoute, setSharedRoute] = useState<{ race: LoadedRace; route: SharedRoute; mode: SharedRouteMode } | null>(null);
  /** This race as loaded, while it's shown cropped to match a shorter comparison; stopping the comparison restores it. */
  const [uncroppedRace, setUncroppedRace] = useState<LoadedRace | null>(null);
  const [ghostPlan, setGhostPlan] = useState<GhostPlan | null>(null);
  const [compareBy, setCompareBy] = useStoredState<CompareBy>("compareBy", "place", isCompareBy);
  /** The chart is laid out by race clock, to compare where the two runners were at the same time. */
  const isSameTime = compareBy === "time" && (comparisonRace != null || ghostPlan != null);
  const [isChooserOpen, setIsChooserOpen] = useState(false);
  const [isCompareDialogOpen, setIsCompareDialogOpen] = useState(false);
  const [loadingComparisonId, setLoadingComparisonId] = useState<number | null>(null);
  const [libraryCourses, setLibraryCourses] = useState<LibraryCourseListing[]>([]);
  const raceCourse = useRaceCourse(loadedRace?.track ?? null, loadedRace ? raceType : null, libraryCourses);
  const { loadedCourse, course } = raceCourse;
  const comparisonRaceType = useMemo(() => comparisonRace && detectRaceType(comparisonRace.track), [comparisonRace]);
  /** The compared race's own course, which may differ from this race's: a friend's race in another city. */
  const comparisonCourse = useRaceCourse(comparisonRace?.track ?? null, comparisonRaceType, libraryCourses);
  const { athlete, disconnect } = useStravaAthlete();
  const searchParams = useSearchParams();
  const stravaActivityId = parseActivityId(searchParams.get("strava"));
  /** Read once: rewriting the URL for the main race drops `compare` until the comparison has loaded. */
  const comparisonIdToRestore = useRef(parseActivityId(searchParams.get("compare")));
  /** The last activity whose fetch finished, shown or failed; the one in the URL is loading until it gets here. */
  const [settledStravaActivityId, setSettledStravaActivityId] = useState<number | null>(null);
  const isLoadingStrava = stravaActivityId != null && settledStravaActivityId !== stravaActivityId;
  /** The URL hash describes the view of a race; only the first race loaded after opening the page restores it. */
  const hasReadViewFromUrl = useRef(false);
  /** Set by a restored view until the library has loaded and the course can be fetched. */
  const courseIdToRestore = useRef<string | null>(null);
  /**
   * Like `courseIdToRestore`, for the compared race's own course. It waits for that Strava activity to load and
   * applies to no other, so a failed restore can't hand the course to the next race compared.
   */
  const comparisonCourseToRestore = useRef<{ activityId: number; courseId: string } | null>(null);

  useEffect(() => {
    if (!loadedRace) return;
    // Only a Strava race can be fetched again, so a comparison survives a reload only when both are.
    const reloadableComparisonId = loadedRace.stravaActivityId ? comparisonRace?.stravaActivityId : undefined;
    const hash = encodeViewState({
      raceType,
      distanceMode,
      selection: selection ?? undefined,
      isZoomed: zoomRange != null,
      courseId: distanceMode === "course" ? loadedCourse?.libraryId : undefined,
      comparisonCourseId: reloadableComparisonId && comparisonCourse.snap ? comparisonCourse.loadedCourse?.libraryId : undefined,
    });
    // A Strava race keeps its id so a reload fetches it again; a file can't be reloaded, so it drops any old id.
    const params = new URLSearchParams();
    if (loadedRace.stravaActivityId) params.set("strava", String(loadedRace.stravaActivityId));
    if (reloadableComparisonId) params.set("compare", String(reloadableComparisonId));
    const query = params.size > 0 ? `?${params}` : "";
    window.history.replaceState(null, "", `${window.location.pathname}${query}${hash ? `#${hash}` : ""}`);
  }, [loadedRace, comparisonRace, raceType, distanceMode, selection, zoomRange, loadedCourse, comparisonCourse.snap, comparisonCourse.loadedCourse]);

  function changeSelection(nextSelection: DistanceRange | null) {
    setSelection(nextSelection);
    setMapFocusRange(null);
    if (!nextSelection) setZoomRange(null);
  }

  /** Clicking a row selects its stretch and frames it on the map; clicking it again lets go. */
  function toggleSegmentSelection(segment: Segment) {
    if (selection && isSameRange(segment, selection)) {
      changeSelection(null);
      return;
    }
    const range = { startDistanceM: segment.startDistanceM, endDistanceM: segment.endDistanceM };
    changeSelection(range);
    setMapFocusRange(range);
  }

  function resetMap() {
    changeSelection(null);
    setMapResetCount((count) => count + 1);
  }

  function changeDistanceMode(mode: DistanceMode) {
    // Each mode measures distance differently, so a selection made in another would point elsewhere.
    setDistanceMode(mode);
    changeSelection(null);
  }

  function toggleZoom() {
    setZoomRange(zoomRange ? null : selection);
  }

  function togglePanel(panel: PanelKey) {
    setHiddenPanels((hidden) => (hidden.includes(panel) ? hidden.filter((key) => key !== panel) : [...hidden, panel]));
  }

  useGlobalShortcuts({
    s: () => setIsChartSmoothed((isSmoothed) => !isSmoothed),
    b: () => setChartStyle((style) => (style === "bars" ? "line" : "bars")),
    z: toggleZoom,
    "?": () => setIsShortcutHelpOpen((isOpen) => !isOpen),
    Escape: () => (isShortcutHelpOpen ? setIsShortcutHelpOpen(false) : changeSelection(null)),
    ...Object.fromEntries(PANEL_LABELS.map(({ key }, index) => [String(index + 1), () => togglePanel(key)])),
  });

  const courseTrack = raceCourse.snap?.track ?? null;
  const isCourseMode = distanceMode === "course" && courseTrack != null;

  useEffect(() => {
    // The library only adds a suggestion, so a failed fetch just means none is offered.
    fetch("/api/courses")
      .then((response) => (response.ok ? response.json() : []))
      .then(setLibraryCourses)
      .catch(() => {});
  }, []);
  const analysis = useMemo(
    () =>
      loadedRace &&
      analyzeRace(
        isCourseMode ? courseTrack : loadedRace.track,
        raceType,
        distanceMode,
        units,
        loadedRace.laps,
        loadedRace.totalKcal,
      ),
    [loadedRace, isCourseMode, courseTrack, raceType, distanceMode, units],
  );
  const samples = useMemo(() => {
    if (!analysis) return null;
    const { beerMile, measuredTrack } = analysis;
    const rawSamples = beerMile
      ? beerMileChartSamples(measuredTrack, beerMile.legs)
      : isSameTime
        ? clockSamples(measuredTrack, raceClockTimes(measuredTrack))
        : chartSamples(measuredTrack);
    return isChartSmoothed ? smoothSamples(rawSamples, beerMile ? BEER_MILE_SMOOTHING_RADIUS : SMOOTHING_RADIUS) : rawSamples;
  }, [analysis, isChartSmoothed, isSameTime]);
  const axis = useMemo(() => {
    if (!analysis || !samples) return null;
    if (analysis.beerMile) return beerMileAxis(analysis.beerMile.legs);
    return isSameTime ? raceClockAxis(analysis.measuredTrack, samples) : distanceAxis(samples);
  }, [analysis, samples, isSameTime]);

  /** Zooms the chart in or out around the cursor, or the middle of the view when the cursor isn't over it. */
  function zoomChart(factor: number) {
    if (!samples || samples.length < 2) return;
    const full = { startDistanceM: samples[0].distanceM, endDistanceM: samples[samples.length - 1].distanceM };
    const view = zoomRange ?? full;
    const isCursorInView = cursor != null && cursor.distanceM >= view.startDistanceM && cursor.distanceM <= view.endDistanceM;
    const anchorM = isCursorInView ? cursor.distanceM : (view.startDistanceM + view.endDistanceM) / 2;
    setZoomRange(zoomedRange(zoomRange, full, factor, anchorM));
  }

  useGlobalShortcuts({
    "+": () => zoomChart(ZOOM_STEP),
    "=": () => zoomChart(ZOOM_STEP),
    "-": () => zoomChart(1 / ZOOM_STEP),
  });

  const comparison = useMemo(() => {
    if (!analysis || (!comparisonRace && !ghostPlan)) return null;
    const built = ghostPlan
      ? {
          // The ghost runs this race's own course, so lining up by distance is exact.
          ...buildComparison(
            analysis.measuredTrack,
            ghostTrack(analysis.measuredTrack, ghostPlan, analysis.profile),
            { name: ghostName(ghostPlan), label: "Ghost", referenceLabel: "You" },
            "distance",
          ),
          note: "Runs this race's course at the planned pace",
        }
      : sharedRoute?.mode === "shared"
        ? buildSharedRaceComparison(
            analysis.measuredTrack,
            loadedRace!.track,
            comparisonRace!,
            { name: comparisonRace!.name, ...raceLabels(loadedRace!.startMs, comparisonRace!.startMs) },
            sharedRoute.route.shared,
            comparisonCourse.snap && comparisonCourse.course
              ? { courseName: comparisonCourse.course.name, track: comparisonCourse.snap.track }
              : null,
          )
        : buildRaceComparison(
          analysis.measuredTrack,
          comparisonRace!,
          { name: comparisonRace!.name, ...raceLabels(loadedRace!.startMs, comparisonRace!.startMs) },
          isCourseMode ? course : null,
          isComparisonReversed,
          comparisonCourse.snap && comparisonCourse.course
            ? { courseName: comparisonCourse.course.name, track: comparisonCourse.snap.track }
            : null,
        );
    const noted =
      sharedRoute?.mode === "crop" && !ghostPlan
        ? {
            ...built,
            note: `Cropped to the stretch both races ran. ${built.note ?? alignmentNote(built.alignment)}`,
          }
        : built;
    return isChartSmoothed ? { ...noted, samples: smoothSamples(noted.samples, SMOOTHING_RADIUS) } : noted;
  }, [
    analysis,
    loadedRace,
    comparisonRace,
    isComparisonReversed,
    sharedRoute,
    ghostPlan,
    isChartSmoothed,
    isCourseMode,
    course,
    comparisonCourse.snap,
    comparisonCourse.course,
  ]);
  const sameTime = useMemo(() => {
    if (!isSameTime || !comparison || !samples) return null;
    const read = sameTimeComparison(comparison, samples);
    const radius = analysis?.beerMile ? BEER_MILE_SMOOTHING_RADIUS : SMOOTHING_RADIUS;
    return isChartSmoothed ? { ...read, samples: smoothSamples(read.samples, radius) } : read;
  }, [isSameTime, comparison, samples, analysis, isChartSmoothed]);
  const trackSplitRows = useMemo(
    () =>
      analysis && isTrackRace(raceType)
        ? withStats(trackSplits(analysis.measuredTrack, trackSplitName), analysis.measuredTrack, analysis.profile)
        : null,
    [analysis, raceType, trackSplitName],
  );
  const selectedSegment = useMemo(
    () => analysis && selection && selectionSegment(analysis.measuredTrack, selection, analysis.profile),
    [analysis, selection],
  );
  const tabs = useMemo((): SegmentTab[] => {
    if (!analysis) return [];
    const highlights: SegmentTab[] = analysis.halves
      ? [
          {
            id: "highlights",
            label: "Highlights",
            segments: analysis.segments,
            // Rows run from 400 m to half the race, so a pace per lap doesn't compare them.
            columnOrder: isTrackRace(raceType) ? DEFAULT_COLUMN_ORDER.filter((key) => key !== "pace") : undefined,
            footer: (
              <>
                <HalvesSummary splits={halvesSplits(analysis.halves, comparison)} />
                {analysis.lapSpread && <LapSpreadSummary spread={analysis.lapSpread} />}
              </>
            ),
          },
        ]
      : [];
    const beerMileTabs: SegmentTab[] = analysis.beerMile
      ? [
          {
            id: "beer-mile",
            label: "Beer mile",
            segments: analysis.beerMile.legs,
            isSequential: true,
            unrecordedFirstRow: analysis.beerMile.isFirstBeerMissing ? "Beer 1" : undefined,
            footer: <BeerSummary beerMile={analysis.beerMile} />,
          },
        ]
      : [];
    // A single lap is just the whole race.
    const laps: SegmentTab[] = analysis.laps.length > 1 ? [{ id: "laps", label: "Watch laps", segments: analysis.laps, isSequential: true }] : [];
    const climbTabs: SegmentTab[] =
      analysis.climbs.length + analysis.descents.length > 0
        ? [
            {
              id: "terrain",
              label: "Terrain",
              segments: analysis.terrain,
              // Sections vary in length, so how long each one is and how steep come first.
              columnOrder: TERRAIN_COLUMNS,
              footer: loadedRace && <TerrainHrZones analysis={analysis} race={loadedRace} />,
            },
          ]
        : [];
    const stopTabs: SegmentTab[] = analysis.stops.length > 0 ? [stopsTab(analysis.stops, comparison, units)] : [];
    const splitTab: SegmentTab = trackSplitRows
      ? {
          id: "splits",
          label: "Splits",
          segments: trackSplitRows,
          isSequential: true,
          toolbar: <SegmentedControl options={TRACK_SPLIT_NAMES} value={trackSplitName} onChange={setTrackSplitName} />,
        }
      : { id: "splits", label: units === "km" ? "Km splits" : "Mile splits", segments: analysis.splits, isSequential: true };
    const allTabs = [
      ...beerMileTabs,
      ...highlights,
      // A beer mile's km or mile marks fall wherever the beers do, so its laps are the only splits that mean anything.
      ...(analysis.beerMile ? [] : [splitTab]),
      ...laps,
      ...climbTabs,
      ...stopTabs,
    ];
    // A dragged selection stays pinned above the rows whichever tab is open; a clicked row is just marked where it is.
    if (!selectedSegment) return allTabs;
    return allTabs.map((tab) =>
      tab.segments.some((segment) => isSameRange(segment, selectedSegment)) ? tab : { ...tab, segments: [selectedSegment, ...tab.segments] },
    );
  }, [analysis, loadedRace, raceType, units, selectedSegment, comparison, trackSplitRows, trackSplitName, setTrackSplitName]);
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const isFlatRace = isTrackRace(raceType) || raceType === "beer-mile";
  const hasForm = samples?.some((sample) => sample.stepLengthM != null || sample.groundContactMs != null) ?? false;
  const flatRaceHiddenPanels: PanelKey[] = isFlatRace ? ["elevation"] : [];
  const chartStyle = isTrackRace(raceType) ? trackChartStyle : roadChartStyle;
  // On a track pace is called per lap.
  const paceUnit: PaceUnit = isTrackRace(raceType) ? "400" : units;
  const setChartStyle = isTrackRace(raceType) ? setTrackChartStyle : setRoadChartStyle;
  // Highlights overlap and terrain sections vary wildly in length, so other tabs fall back to the splits.
  const barTab = activeTab?.isSequential ? activeTab : tabs.find((tab) => tab.id === "splits");
  const bars = chartStyle === "bars" ? (barTab?.segments.filter((segment) => segment.id !== "selection") ?? null) : null;
  // Bars are hovered a whole row at a time, so there's no single point to mark.
  const visibleCursor = bars ? null : cursor;
  const hoveredSegment = tabs.flatMap((tab) => tab.segments).find((segment) => segment.id === hoveredSegmentId) ?? null;
  const highlightedSegment = hoveredSegment ?? selectedSegment ?? null;

  /**
   * A race on another course is compared on a map of its own. One that matches this course run the other
   * way round, or one that covers only part of the other, is held back with a question first.
   */
  function showComparison(race: LoadedRace) {
    if (!loadedRace || isSameCourseBothWays(loadedRace.track, race.track)) {
      startComparison(race, false);
      return;
    }
    // Only worth cropping for if it isn't simply this course run the other way.
    const isReversed = isReversedCourse(loadedRace.track, race.track);
    const route = isReversed ? null : cropToSharedStretch(loadedRace.track, race.track);
    if (isReversed) {
      setComparisonSuggestion({ kind: "reverse", race });
      setComparisonError(null);
    } else if (route) {
      setComparisonSuggestion({ kind: "shared", race, route });
      setComparisonError(null);
    } else {
      startComparison(race, false);
    }
  }

  function startComparison(race: LoadedRace, isReversed: boolean) {
    setComparisonRace(race);
    comparisonCourse.reset();
    setIsComparisonReversed(isReversed);
    setSharedRoute(null);
    setComparisonSuggestion(null);
    setGhostPlan(null);
    setComparisonError(null);
  }

  function acceptSuggestion(suggestion: ComparisonSuggestion, mode: ReverseMode | SharedRouteMode) {
    if (suggestion.kind === "reverse") startComparison(suggestion.race, mode === "reverse");
    else compareOnSharedRoute(suggestion.race, suggestion.route, mode as SharedRouteMode);
  }

  /**
   * Compares `race`, which shares part of this race's route, as `mode` says, starting from both races as loaded
   * so the mode can be switched back and forth. Cropping this race shows its shared stretch as the race, keeping
   * the original for switching back and for `stopComparing`.
   */
  function compareOnSharedRoute(race: LoadedRace, route: SharedRoute, mode: SharedRouteMode) {
    const original = uncroppedRace ?? loadedRace!;
    if (mode === "crop" && route.reference) {
      showRace(cropRace(original, route.reference), original.name, original.stravaActivityId);
      setUncroppedRace(original);
    } else if (uncroppedRace) {
      showRace(uncroppedRace, uncroppedRace.name, uncroppedRace.stravaActivityId);
    }
    startComparison(mode === "crop" && route.comparison ? cropRace(race, route.comparison) : race, false);
    setSharedRoute({ race, route, mode });
  }

  /** Ends any comparison or ghost, putting this race back as loaded if it was cropped to match. */
  function stopComparing() {
    if (uncroppedRace) {
      showRace(uncroppedRace, uncroppedRace.name, uncroppedRace.stravaActivityId);
      return;
    }
    setComparisonRace(null);
    comparisonCourse.reset();
    setGhostPlan(null);
    setSharedRoute(null);
  }

  async function handleComparisonFile(file: File) {
    try {
      showComparison({ ...parseTrackFile(file.name, await file.arrayBuffer()), name: raceNameFromFile(file.name) });
    } catch (error) {
      setComparisonError(error instanceof TrackParseError ? error.message : "Could not read this file.");
    }
  }

  async function loadStravaComparison(activityId: number) {
    setIsCompareDialogOpen(false);
    setLoadingComparisonId(activityId);
    try {
      const race = await fetchStravaRace(activityId);
      // The same race in other years shares a name, so the year tells them apart in the legend.
      showComparison({ ...race, name: `${race.name} (${new Date(race.startMs).getFullYear()})` });
    } catch (error) {
      const { message, needsReconnect } = stravaLoadError(error);
      // Reconnecting needs the Connect button, which sits with the page's load errors.
      if (needsReconnect) setLoadError({ message, needsReconnect });
      else setComparisonError(message);
    } finally {
      setLoadingComparisonId(null);
    }
  }

  const restoreComparison = useEffectEvent((activityId: number) => loadStravaComparison(activityId));

  useEffect(() => {
    const activityId = comparisonIdToRestore.current;
    if (!loadedRace?.stravaActivityId || activityId == null) return;
    comparisonIdToRestore.current = null;
    restoreComparison(activityId);
  }, [loadedRace]);

  async function snapToLibraryCourse() {
    if (raceCourse.libraryMatch && (await raceCourse.loadLibraryCourse(raceCourse.libraryMatch))) changeDistanceMode("course");
  }

  async function handleCourseFile(file: File) {
    if (await raceCourse.loadCourseFile(file, raceNameFromFile(file.name))) changeDistanceMode("course");
  }

  // Course mode is already set from the URL, so the restored selection, measured along the course, stays.
  const restoreCourse = useEffectEvent(async (listing: LibraryCourseListing | undefined) => {
    if (!listing || !(await raceCourse.loadLibraryCourse(listing))) setDistanceMode("watch");
  });

  useEffect(() => {
    const courseId = courseIdToRestore.current;
    if (!loadedRace || courseId == null || libraryCourses.length === 0) return;
    courseIdToRestore.current = null;
    restoreCourse(libraryCourses.find((listing) => listing.id === courseId));
  }, [loadedRace, libraryCourses]);

  // A course that no longer fits, or left the library, just leaves the compared race on watch distance.
  const restoreComparisonCourse = useEffectEvent((listing: LibraryCourseListing | undefined) => {
    if (listing) comparisonCourse.loadLibraryCourse(listing);
  });

  useEffect(() => {
    const pending = comparisonCourseToRestore.current;
    if (!pending || comparisonRace?.stravaActivityId !== pending.activityId || libraryCourses.length === 0) return;
    comparisonCourseToRestore.current = null;
    restoreComparisonCourse(libraryCourses.find((listing) => listing.id === pending.courseId));
  }, [comparisonRace, libraryCourses]);

  function finishCourseWhereRunStopped() {
    raceCourse.finishWhereRunStopped();
    changeSelection(null);
  }

  function showRace(parsedRace: ParsedRace, name: string, stravaActivityId?: number) {
    const savedView = hasReadViewFromUrl.current ? {} : decodeViewState(window.location.hash);
    hasReadViewFromUrl.current = true;
    setLoadedRace({ ...parsedRace, name, stravaActivityId });
    // A comparison was checked against the previous race's course, which this one may not share,
    // and a ghost's target time was set for the previous race's distance.
    setComparisonRace(null);
    setComparisonError(null);
    setGhostPlan(null);
    setComparisonSuggestion(null);
    setSharedRoute(null);
    setUncroppedRace(null);
    const nextRaceType = savedView.raceType ?? detectRaceType(parsedRace.track);
    setRaceType(nextRaceType);
    setActiveTabId(null);
    raceCourse.reset();
    const nextDistanceMode = savedView.distanceMode ?? defaultDistanceMode(nextRaceType, distanceMode);
    courseIdToRestore.current = nextDistanceMode === "course" ? (savedView.courseId ?? null) : null;
    const comparisonIdInUrl = comparisonIdToRestore.current;
    comparisonCourseToRestore.current =
      savedView.comparisonCourseId && comparisonIdInUrl != null ? { activityId: comparisonIdInUrl, courseId: savedView.comparisonCourseId } : null;
    // Only a library course can be fetched again; an uploaded one went with the page, and a selection
    // measured along it would point elsewhere on watch distance.
    const isCourseLost = nextDistanceMode === "course" && !courseIdToRestore.current;
    const restoredSelection = isCourseLost ? null : (savedView.selection ?? null);
    setDistanceMode(isCourseLost ? "watch" : nextDistanceMode);
    setSelection(restoredSelection);
    setZoomRange(savedView.isZoomed && restoredSelection ? restoredSelection : null);
    setLoadError(null);
    setIsChooserOpen(false);
  }

  async function handleFile(file: File) {
    try {
      showRace(parseTrackFile(file.name, await file.arrayBuffer()), raceNameFromFile(file.name));
    } catch (error) {
      setLoadError({ message: error instanceof TrackParseError ? error.message : "Could not read this file." });
    }
  }

  const showStravaRace = useEffectEvent((race: LoadedRace) => showRace(race, race.name, race.stravaActivityId));

  useEffect(() => {
    if (stravaActivityId == null) return;
    // Dropping a file meanwhile removes the id from the URL, and that race must not be replaced when this resolves.
    let isCurrent = true;
    fetchStravaRace(stravaActivityId)
      .then((race) => isCurrent && showStravaRace(race))
      .catch((error) => isCurrent && setLoadError(stravaLoadError(error)))
      .finally(() => isCurrent && setSettledStravaActivityId(stravaActivityId));
    return () => {
      isCurrent = false;
    };
  }, [stravaActivityId]);

  const loadStatus = (
    <>
      {isLoadingStrava && <p className="text-sm text-zinc-500">Loading from Strava…</p>}
      {loadError && !isLoadingStrava && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-red-600 dark:text-red-400">{loadError.message}</p>
          {loadError.needsReconnect && <ConnectWithStrava />}
        </div>
      )}
    </>
  );

  if (!loadedRace || !analysis) {
    return (
      <StartScreen>
        <div className="flex flex-col gap-6">
          <StartChooser athlete={athlete} onDisconnect={disconnect} onFile={handleFile} isCollapsible={false} isOpen onOpenChange={() => {}} />
          {loadStatus}
        </div>
      </StartScreen>
    );
  }

  const watchDistanceM = loadedRace.track[loadedRace.track.length - 1].distanceM;
  const isComparingRace = comparisonRace != null && comparison != null;
  /**
   * The compared race can be snapped onto a course of its own unless it's already measured along this race's
   * course, or played backwards along it.
   */
  // Compared over a shared stretch, the other race isn't measured along this race's course, so it keeps its own choice.
  const isOnThisCourse = isCourseMode && comparison?.isSameCourse === true && !comparison.sharedRange;
  const hasOwnCourseChoice = isComparingRace && !ghostPlan && !isComparisonReversed && !isOnThisCourse;
  const referenceCourseStatus = (
    <CourseStatus
      units={units}
      courseName={isCourseMode && course ? course.name : null}
      libraryCourseName={raceCourse.libraryMatch?.name ?? null}
      distanceError={watchDistanceError(raceType, loadedRace.track[loadedRace.track.length - 1].distanceM)}
      shortOfFinishM={raceCourse.snap?.shortOfFinishM ?? 0}
      problem={raceCourse.problem}
      onCourseFile={handleCourseFile}
      onUseLibraryCourse={snapToLibraryCourse}
      onUseWatchDistance={() => changeDistanceMode("watch")}
      onFinishWhereRunStopped={finishCourseWhereRunStopped}
      onClearProblem={raceCourse.dismiss}
    />
  );
  // Measured along this race's course, the compared race has no choice of its own to offer.
  const comparisonCourseStatus = hasOwnCourseChoice ? (
    <CourseStatus
      units={units}
      courseName={comparisonCourse.snap && comparisonCourse.course ? comparisonCourse.course.name : null}
      libraryCourseName={comparisonCourse.libraryMatch?.name ?? null}
      distanceError={comparisonRaceType && watchDistanceError(comparisonRaceType, comparisonRace.track[comparisonRace.track.length - 1].distanceM)}
      shortOfFinishM={comparisonCourse.snap?.shortOfFinishM ?? 0}
      problem={comparisonCourse.problem}
      onCourseFile={(file) => comparisonCourse.loadCourseFile(file, raceNameFromFile(file.name))}
      onUseLibraryCourse={() => comparisonCourse.libraryMatch && comparisonCourse.loadLibraryCourse(comparisonCourse.libraryMatch)}
      onUseWatchDistance={comparisonCourse.reset}
      onFinishWhereRunStopped={comparisonCourse.finishWhereRunStopped}
      onClearProblem={comparisonCourse.dismiss}
    />
  ) : isOnThisCourse && course ? (
    <CourseName name={course.name} />
  ) : null;
  const header = (
    <>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="text-sm font-bold tracking-tight text-zinc-500">Race splits</span>
        <h1 className="text-lg font-semibold">{loadedRace.name}</h1>
        {loadedRace.stravaActivityId && (
          <a
            href={`https://www.strava.com/activities/${loadedRace.stravaActivityId}`}
            target="_blank"
            rel="noopener"
            className="text-sm font-bold text-[#FC5200] underline-offset-2 hover:underline"
          >
            View on Strava
          </a>
        )}
        <p className="text-sm tabular-nums text-zinc-600 dark:text-zinc-400">
          {formatDuration(analysis.totalSec)}
          {raceType === "trail" && ` · moving ${formatDuration(analysis.movingSec)}`} · {formatDistance(analysis.totalDistanceM, units)} {units}
          {analysis.beerMile && ` · ${beerMileSummary(analysis.beerMile)}`}
          {analysis.ascentM > 0 && !isFlatRace && ` · +${Math.round(analysis.ascentM)} m / −${Math.round(analysis.descentM)} m`}
        </p>
        {/* When comparing, each race's weather sits beside its finish time instead. */}
        {!isComparingRace && <RaceWeather race={loadedRace} />}
        <div className="ml-auto flex gap-4 text-sm text-zinc-600 dark:text-zinc-400">
          <Link
            href={loadedRace.stravaActivityId ? `/plan?strava=${loadedRace.stravaActivityId}` : "/plan"}
            onClick={() => setPlanSource({ kind: "race", race: loadedRace })}
            className="underline underline-offset-2"
          >
            Make a plan from this race
          </Link>
          <button type="button" onClick={() => setIsChooserOpen(true)} className="underline underline-offset-2">
            Load another race
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <RaceControls
          raceType={raceType}
          onRaceTypeChange={setRaceType}
          distanceMode={distanceMode}
          onDistanceModeChange={changeDistanceMode}
          units={units}
          onUnitsChange={setUnits}
          watchDistanceM={watchDistanceM}
          officialDistanceM={analysis.beerMile?.officialDistanceM}
          course={course && courseTrack ? { name: course.name, distanceM: course.points[course.points.length - 1].distanceM } : null}
          onCourseFile={handleCourseFile}
        />
        {raceType === "trail" && <GaitSummary analysis={analysis} race={loadedRace} />}
      </div>
      {/* While two races are compared, each race's course sits in its row of the comparison instead. */}
      {!isComparingRace && (
        <CourseNotice
          units={units}
          distanceError={watchDistanceError(raceType, watchDistanceM)}
          courseName={courseTrack && course ? course.name : null}
          libraryCourseName={raceCourse.libraryMatch?.name ?? null}
          isCourseMode={isCourseMode}
          shortOfFinishM={raceCourse.snap?.shortOfFinishM ?? 0}
          onFinishWhereRunStopped={finishCourseWhereRunStopped}
          problem={raceCourse.problem}
          isDismissed={raceCourse.isDismissed}
          onCourseFile={handleCourseFile}
          onUseLibraryCourse={snapToLibraryCourse}
          onUseWatchDistance={() => changeDistanceMode("watch")}
          onDismiss={raceCourse.dismiss}
        />
      )}
      <ComparisonPicker
        totals={comparison?.delta.length ? comparisonTotals(comparison, analysis.measuredTrack, analysis.totalSec, units) : null}
        weather={isComparingRace ? { reference: <RaceWeather race={loadedRace} />, other: <RaceWeather race={comparisonRace} /> } : null}
        courses={isComparingRace ? { reference: referenceCourseStatus, other: comparisonCourseStatus } : null}
        onFile={handleComparisonFile}
        onCompareStrava={athlete ? () => setIsCompareDialogOpen(true) : undefined}
        isReversed={isComparingRace && isComparisonReversed}
        cropped={{
          reference: isComparingRace && sharedRoute?.mode === "crop" && sharedRoute.route.reference != null,
          comparison: isComparingRace && sharedRoute?.mode === "crop" && sharedRoute.route.comparison != null,
        }}
        modeControl={
          <>
            {isComparingRace && sharedRoute && (
              <ComparisonModeSelect
                options={sharedRouteModeOptions(sharedRoute.route, (uncroppedRace ?? loadedRace).name, sharedRoute.race.name)}
                mode={sharedRoute.mode}
                onChange={(mode) => compareOnSharedRoute(sharedRoute.race, sharedRoute.route, mode)}
                label="How to compare the races' shared route"
                className="border-zinc-300 bg-white text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            )}
            <span className="flex items-center gap-2">
              Compare at
              <SegmentedControl options={COMPARE_BY} value={compareBy} onChange={setCompareBy} label={(option) => `Same ${option}`} />
            </span>
          </>
        }
        onStartGhost={() => {
          setComparisonRace(null);
          setComparisonError(null);
          setComparisonSuggestion(null);
          // Start from the actual time rounded down to the minute: a target just ahead of this run.
          setGhostPlan({ targetSec: Math.floor(analysis.totalSec / 60) * 60, strategy: "even-pace", negativeSplitSec: 60 });
        }}
        onRemove={stopComparing}
      />
      {ghostPlan && <GhostControls plan={ghostPlan} onPlanChange={setGhostPlan} canPaceByEffort={!isTrackRace(raceType)} />}
      {loadingComparisonId != null && <p className="text-sm text-zinc-500">Loading the comparison from Strava…</p>}
      {comparisonSuggestion && (
        <ComparisonSuggestionPrompt
          key={raceKey(comparisonSuggestion.race)}
          suggestion={comparisonSuggestion}
          referenceName={loadedRace.name}
          units={units}
          onChoose={(mode) => acceptSuggestion(comparisonSuggestion, mode)}
        />
      )}
      {comparisonError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {comparisonError}
        </p>
      )}
      {loadStatus}
    </>
  );

  return (
    <>
      <Cockpit
        header={header}
        isTableCollapsed={isTableCollapsed}
        table={
          <SegmentTable
            key={raceKey(loadedRace)}
            tabs={tabs}
            activeTab={activeTab}
            onActiveTabChange={setActiveTabId}
            units={units}
            paceUnit={paceUnit}
            comparison={comparison}
            hiddenColumns={isFlatRace ? FLAT_RACE_HIDDEN_COLUMNS : []}
            isCollapsed={isTableCollapsed}
            onCollapsedChange={setIsTableCollapsed}
            hoveredSegmentId={hoveredSegmentId}
            onHoverSegment={setHoveredSegmentId}
            selection={selection}
            onSelectSegment={toggleSegmentSelection}
          />
        }
        map={
          <RouteMap
            key={raceKey(loadedRace)}
            measuredTrack={analysis.measuredTrack}
            onReset={resetMap}
            hasViewToReset={selection != null || zoomRange != null}
            resetCount={mapResetCount}
            highlightedSegment={highlightedSegment}
            isHighlightSelected={selectedSegment != null && (hoveredSegment == null || isSameRange(hoveredSegment, selectedSegment))}
            raceName={loadedRace.name}
            // A ghost runs this race's own route, so there's no second line to draw.
            comparison={comparisonRace ? comparison : null}
            hoveredDistanceM={visibleCursor?.distanceM ?? null}
            comparisonCursor={comparison && visibleCursor && comparisonCursorPosition(comparison, visibleCursor, compareBy)}
            focusRange={mapFocusRange ?? zoomRange}
          />
        }
        chart={
          samples && axis && (
            <>
              <ChartToolbar
                units={units}
                chartStyle={chartStyle}
                onChartStyleChange={setChartStyle}
                unavailablePanels={[...flatRaceHiddenPanels, ...(hasForm ? [] : ["form" as const])]}
                selection={selection}
                isZoomed={zoomRange != null}
                onToggleZoom={toggleZoom}
                onZoomBy={zoomChart}
                onClearSelection={() => changeSelection(null)}
                hiddenPanels={hiddenPanels}
                onTogglePanel={togglePanel}
                isSmoothed={isChartSmoothed}
                onSmoothedChange={setIsChartSmoothed}
                smoothingWindowM={SMOOTHING_WINDOW_M}
                onShowShortcuts={() => setIsShortcutHelpOpen(true)}
              />
              <div className="min-h-0 flex-1">
                <RaceChart
                  axis={axis}
                  samples={samples}
                  units={units}
                  paceUnit={paceUnit}
                  highlightedSegment={highlightedSegment}
                  selection={selection}
                  onSelectionChange={changeSelection}
                  zoomRange={zoomRange}
                  onZoomChange={setZoomRange}
                  hiddenPanels={[...hiddenPanels, ...flatRaceHiddenPanels]}
                  comparison={comparison}
                  sameTime={sameTime}
                  raceName={loadedRace.name}
                  cursor={visibleCursor}
                  onCursorChange={setCursor}
                  bars={bars}
                  onHoverSegment={setHoveredSegmentId}
                  beers={analysis.beerMile?.legs.filter((leg) => leg.beerMileLeg === "beer") ?? []}
                />
              </div>
            </>
          )
        }
      />
      {isChooserOpen && (
        <Dialog title="Load another race" onClose={() => setIsChooserOpen(false)}>
          <StartChooser athlete={athlete} onDisconnect={disconnect} onFile={handleFile} isCollapsible={false} isOpen onOpenChange={setIsChooserOpen} />
        </Dialog>
      )}
      {isCompareDialogOpen && (
        <StravaCompareDialog
          race={{
            startMs: loadedRace.startMs,
            distanceM: loadedRace.track[loadedRace.track.length - 1].distanceM,
            start: raceStart(loadedRace.track),
            stravaActivityId: loadedRace.stravaActivityId,
          }}
          onPick={(activity) => loadStravaComparison(activity.id)}
          onReconnectNeeded={() => {
            setIsCompareDialogOpen(false);
            setLoadError({ message: "Your Strava connection has expired. Connect again.", needsReconnect: true });
          }}
          onClose={() => setIsCompareDialogOpen(false)}
        />
      )}
      {isShortcutHelpOpen && <ShortcutHelp onClose={() => setIsShortcutHelpOpen(false)} />}
    </>
  );
}
