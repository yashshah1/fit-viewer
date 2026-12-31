"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { analyzeRace, detectRaceType, isTrackRace, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import type { BeerMile } from "@/lib/analysis/beerMile";
import type { Halves } from "@/lib/analysis/halves";
import { distanceAtTime } from "@/lib/analysis/interpolate";
import type { Segment } from "@/lib/analysis/segment";
import { withStats } from "@/lib/analysis/segmentStats";
import { selectionSegment, type DistanceRange } from "@/lib/analysis/selection";
import { stopSegments } from "@/lib/analysis/stops";
import { isTrackSplitName, TRACK_SPLIT_NAMES, trackSplits, type TrackSplitName } from "@/lib/analysis/unitSplits";
import { BEER_MILE_STEP_SEC, beerMileChartSamples, CHART_STEP_M, chartSamples, clockSamples, raceClockTimes, smoothSamples } from "@/lib/chart/chartSamples";
import { beerMileAxis, distanceAxis, raceClockAxis, type RacePoint } from "@/lib/chart/chartAxis";
import { formatDuration } from "@/lib/format";
import { formatDistance, isUnits, type PaceUnit, type Units } from "@/lib/units";
import { nameBesideOthers, raceNameFromFile, type LoadedRace } from "@/lib/loadedRace";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import { fetchStravaRace, parseActivityId, parseActivityIds, stravaLoadError, type LoadError } from "@/lib/strava/fetchRace";
import { firstPosition } from "@/lib/geo";
import type { ParsedRace, TrackPoint } from "@/lib/track";
import { ANY_COMPARED_RACE, decodeViewState, encodeViewState, readableParams, type ViewState } from "@/lib/viewState";
import { comparisonHalvesDiffSec } from "@/lib/compare/comparison";
import { compareEntrant, comparisonTotals, entrantLabels, entrantRace, OPEN_RACE_ID, routeModeOf, type EntrantComparison, type RaceEntrant } from "@/lib/compare/entrant";
import { matchStops } from "@/lib/compare/matchStops";
import { MAX_RACES, REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { comparisonCursorPosition, lastFinishSec, sameTimeComparison, type CompareBy } from "@/lib/compare/sameTime";
import { standingsAt } from "@/lib/compare/standings";
import { matchLibraryCourse, type LibraryCourseListing } from "@/lib/course/courseLibrary";
import { watchDistanceError } from "@/lib/course/courseSuggestion";
import { fetchLibraryCourse, finishedWhereRunStopped, NO_COURSE, readCourse, withoutProblem } from "@/lib/course/fitCourse";
import { zoomedRange, ZOOM_STEP } from "@/lib/chart/zoom";
import { ChartToolbar } from "./ChartToolbar";
import { ComparisonModeSelect, sharedRouteModeOptions } from "./ComparisonModeSelect";
import { ComparisonPicker } from "./ComparisonPicker";
import { GhostControls } from "./GhostControls";
import { PANEL_LABELS, RaceChart, type ChartStyle, type PanelKey } from "./RaceChart";
import { RaceControls, SegmentedControl } from "./RaceControls";
import { RaceWeather } from "./RaceWeather";
import type { RaceMark } from "./RaceMarker";
import { ReplayPanel } from "./ReplayPanel";
import { takeReviewSet, type ReviewSet } from "./reviewSet";
import { RouteQuestionPrompt } from "./RouteQuestionPrompt";
import { BeerSummary, HalvesSummary, LapSpreadSummary, type HalvesSplit } from "./HalvesSummary";
import { DEFAULT_COLUMN_ORDER, SegmentTable, type ColumnKey, type SegmentTab } from "./SegmentTable";
import { ShortcutHelp } from "./ShortcutHelp";
import { Cockpit } from "./Cockpit";
import { CourseNotice } from "./CourseNotice";
import { CourseName, CourseStatus } from "./CourseStatus";
import { Dialog } from "./Dialog";
import { ConnectWithStrava, StartChooser } from "./StartChooser";
import { Standings } from "./Standings";
import { StartScreen } from "./StartScreen";
import { StravaCompareDialog } from "./StravaCompareDialog";
import { useStravaAthlete } from "./useStravaAthlete";
import { GaitSummary, TerrainHrZones } from "./TrailSummary";
import { addComparedRaces } from "./compare/comparedRaces";
import { setPlanSource } from "./plan/planSource";
import { useEntrants, type StravaPick } from "./useEntrants";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useRaceCourse } from "./useRaceCourse";
import { useReplay } from "./useReplay";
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
 * A stop covers only a few metres, so timing another race over the same metres says nothing.
 * Instead each stop is paired with the other races' stops at the same place, usually the same aid station.
 */
function stopsTab(stops: Segment[], comparisons: EntrantComparison[], units: Units): SegmentTab {
  if (comparisons.length === 0) return { id: "stops", label: "Stops", segments: stops };
  const { segments, times } = matchStops(stops, new Map(comparisons.map(({ id, aligned }) => [id, stopSegments(aligned, units)])));
  return { id: "stops", label: "Stops", segments, comparisonTimes: times };
}

/** This race's split, and while comparing, each other race's over the same two halves, marked with its chart colour. */
function halvesSplits(halves: Halves, comparisons: EntrantComparison[]): HalvesSplit[] {
  if (comparisons.length === 0) return [{ diffSec: halves.diffSec }];
  const others = comparisons.flatMap((comparison) => {
    const diffSec = comparisonHalvesDiffSec(comparison, halves.first, halves.second);
    return diffSec == null ? [] : [{ diffSec, race: { label: comparison.label, colorVar: comparison.colorVar } }];
  });
  return [{ diffSec: halves.diffSec, race: { label: comparisons[0].referenceLabel, colorVar: REFERENCE_COLOR_VAR } }, ...others];
}

function cursorsOf(comparisons: EntrantComparison[], cursor: RacePoint, compareBy: CompareBy) {
  return comparisons.flatMap((comparison) => {
    const position = comparisonCursorPosition(comparison, cursor, compareBy);
    return position ? [{ id: comparison.id, colorVar: comparison.colorVar, position }] : [];
  });
}

/** Matches a row to the selection; the two come from separate interpolations, so allow a few centimetres. */
function isSameRange(a: DistanceRange, b: DistanceRange): boolean {
  return Math.abs(a.startDistanceM - b.startDistanceM) < 0.5 && Math.abs(a.endDistanceM - b.endDistanceM) < 0.5;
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
  // Reconnecting needs the Connect button, which sits with the page's load errors.
  const entrants = useEntrants(loadedRace, (message) => setLoadError({ message, needsReconnect: true }));
  /** The race on screen: `loadedRace`, or the stretch of it a shorter race is compared over. */
  const { openRace } = entrants;
  const entrant = entrants.focused;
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
  /** The crop the view was last set up for. */
  const [viewedCrop, setViewedCrop] = useState<DistanceRange | null>(null);
  // Form starts hidden because its two panels push the others off a laptop screen. The setting was renamed when
  // Form was added, since choices saved before then would have shown it.
  const [hiddenPanels, setHiddenPanels] = useStoredState<PanelKey[]>("hiddenChartPanels", ["form"], isPanelKeys);
  const [isShortcutHelpOpen, setIsShortcutHelpOpen] = useState(false);
  const [compareBy, setCompareBy] = useStoredState<CompareBy>("compareBy", "place", isCompareBy);
  /** The chart is laid out by race clock, to compare where the two runners were at the same time. */
  const isSameTime = compareBy === "time" && entrant != null;
  const [isChooserOpen, setIsChooserOpen] = useState(false);
  const [isCompareDialogOpen, setIsCompareDialogOpen] = useState(false);
  const [libraryCourses, setLibraryCourses] = useState<LibraryCourseListing[]>([]);
  const raceCourse = useRaceCourse(openRace?.track ?? null, openRace ? raceType : null, libraryCourses);
  const { loadedCourse, course } = raceCourse;
  const compared = entrant?.kind === "race" ? entrantRace(entrant) : null;
  const comparedLibraryMatch = useMemo(() => compared && matchLibraryCourse(compared.race.track, libraryCourses), [compared, libraryCourses]);
  const { athlete, disconnect } = useStravaAthlete();
  const searchParams = useSearchParams();
  const stravaActivityId = parseActivityId(searchParams.get("strava"));
  /** Read once: rewriting the URL for the main race drops `compare` until those races have loaded. */
  const comparedToRestore = useRef<StravaPick[]>(parseActivityIds(searchParams.get("compare")).map((id) => ({ id, name: `Activity ${id}` })));
  /** The last activity whose fetch finished, shown or failed; the one in the URL is loading until it gets here. */
  const [settledStravaActivityId, setSettledStravaActivityId] = useState<number | null>(null);
  const isStravaRaceOpen = stravaActivityId != null && loadedRace?.stravaActivityId === stravaActivityId;
  const isLoadingStrava = stravaActivityId != null && !isStravaRaceOpen && settledStravaActivityId !== stravaActivityId;
  /** The URL hash describes the view of a race; only the first race loaded after opening the page restores it. */
  const hasReadViewFromUrl = useRef(false);
  /** Set by a restored view until the library has loaded and the course can be fetched. */
  const courseIdToRestore = useRef<string | null>(null);
  /** Like `courseIdToRestore`, for the compared races' own courses, by activity id. Each waits for its race to load. */
  const comparedCoursesToRestore = useRef(new Map<number, string>());
  /** Only a Strava race can be fetched again, so a comparison survives a reload only when both are. */
  const reloadableEntrants = useMemo(
    () => (openRace?.stravaActivityId ? entrants.entrants.filter((other) => other.kind === "race" && other.race.stravaActivityId != null) : []) as RaceEntrant[],
    [openRace, entrants.entrants],
  );

  useEffect(() => {
    if (!openRace) return;
    const hash = encodeViewState({
      raceType,
      distanceMode,
      selection: selection ?? undefined,
      isZoomed: zoomRange != null,
      courseId: distanceMode === "course" ? loadedCourse?.libraryId : undefined,
      compared: Object.fromEntries(
        reloadableEntrants.map((other) => {
          const { courseFit } = entrantRace(other);
          return [other.race.stravaActivityId, { courseId: courseFit?.snap ? courseFit.course.libraryId : undefined, routeMode: routeModeOf(other) }];
        }),
      ),
    });
    // A Strava race keeps its id so a reload fetches it again; a file can't be reloaded, so it drops any old id.
    const params = new URLSearchParams();
    if (openRace.stravaActivityId) params.set("strava", String(openRace.stravaActivityId));
    if (reloadableEntrants.length > 0) params.set("compare", reloadableEntrants.map((other) => other.race.stravaActivityId).join());
    const query = params.size > 0 ? `?${readableParams(params)}` : "";
    window.history.replaceState(null, "", `${window.location.pathname}${query}${hash ? `#${hash}` : ""}`);
  }, [openRace, reloadableEntrants, raceType, distanceMode, selection, zoomRange, loadedCourse]);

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
      openRace &&
      analyzeRace(
        isCourseMode ? courseTrack : openRace.track,
        raceType,
        distanceMode,
        units,
        openRace.laps,
        openRace.totalKcal,
      ),
    [openRace, isCourseMode, courseTrack, raceType, distanceMode, units],
  );
  const reference = useMemo(
    () => openRace && analysis && { race: openRace, analysis, course: isCourseMode ? course : null },
    [openRace, analysis, isCourseMode, course],
  );
  const comparisons = useMemo(() => {
    if (!reference) return [];
    const labels = entrantLabels(reference.race, entrants.entrants, entrants.ownLabels);
    return entrants.entrants.map((other) => compareEntrant(reference, other, labels));
  }, [reference, entrants.entrants, entrants.ownLabels]);
  /** By race clock the chart runs until the last runner is in, not just the open race. */
  const clockEndSec = isSameTime && analysis ? lastFinishSec(analysis.measuredTrack, comparisons) : undefined;
  const samples = useMemo(() => {
    if (!analysis) return null;
    const { beerMile, measuredTrack } = analysis;
    const rawSamples = beerMile
      ? beerMileChartSamples(measuredTrack, beerMile.legs, BEER_MILE_STEP_SEC, clockEndSec)
      : isSameTime
        ? clockSamples(measuredTrack, raceClockTimes(measuredTrack, clockEndSec))
        : chartSamples(measuredTrack);
    return isChartSmoothed ? smoothSamples(rawSamples, beerMile ? BEER_MILE_SMOOTHING_RADIUS : SMOOTHING_RADIUS) : rawSamples;
  }, [analysis, isChartSmoothed, isSameTime, clockEndSec]);
  const axis = useMemo(() => {
    if (!analysis || !samples) return null;
    if (analysis.beerMile) return beerMileAxis(analysis.beerMile.legs, clockEndSec);
    return isSameTime ? raceClockAxis(analysis.measuredTrack, samples) : distanceAxis(samples);
  }, [analysis, samples, isSameTime, clockEndSec]);

  const replay = useReplay(
    analysis && clockEndSec != null && clockEndSec > analysis.measuredTrack[0].elapsedSec
      ? { startSec: analysis.measuredTrack[0].elapsedSec, endSec: clockEndSec }
      : null,
  );
  const replayCursor = useMemo(
    () => analysis && replay.clockSec != null ? { elapsedSec: replay.clockSec, distanceM: distanceAtTime(analysis.measuredTrack, replay.clockSec) } : null,
    [analysis, replay.clockSec],
  );

  // A pointer left resting on the chart would otherwise hold the view at its own moment while the race plays on.
  function toggleReplay() {
    setCursor(null);
    replay.toggle();
  }

  function moveReplayTo({ elapsedSec }: RacePoint) {
    setCursor(null);
    replay.seek(elapsedSec);
  }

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
    ...(isSameTime ? { " ": toggleReplay } : {}),
  });

  /** The focused entrant's comparison, for everything with room for only one. */
  const comparison = useMemo(() => {
    const focused = comparisons.find(({ id }) => id === entrant?.id) ?? null;
    return focused && isChartSmoothed ? { ...focused, samples: smoothSamples(focused.samples, SMOOTHING_RADIUS) } : focused;
  }, [comparisons, entrant, isChartSmoothed]);
  const sameTimes = useMemo(() => {
    if (!isSameTime || !samples) return null;
    const radius = analysis?.beerMile ? BEER_MILE_SMOOTHING_RADIUS : SMOOTHING_RADIUS;
    return new Map(
      comparisons.map((other) => {
        const read = sameTimeComparison(other, samples);
        return [other.id, isChartSmoothed ? { ...read, samples: smoothSamples(read.samples, radius) } : read];
      }),
    );
  }, [isSameTime, comparisons, samples, analysis, isChartSmoothed]);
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
  // Finding every race's stops walks each whole track, so it's kept apart from what a new selection rebuilds.
  const stopTabs = useMemo(
    () => (analysis && analysis.stops.length > 0 ? [stopsTab(analysis.stops, comparisons, units)] : []),
    [analysis, comparisons, units],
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
                <HalvesSummary splits={halvesSplits(analysis.halves, comparisons)} />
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
              footer: openRace && <TerrainHrZones analysis={analysis} race={openRace} />,
            },
          ]
        : [];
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
  }, [analysis, openRace, raceType, units, selectedSegment, comparisons, stopTabs, trackSplitRows, trackSplitName, setTrackSplitName]);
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
  // Hovering a paused replay looks at another moment without moving it. Bars are hovered a whole row at a time,
  // so there's no single point to mark.
  const visibleCursor = (bars ? null : cursor) ?? replayCursor;
  const hoveredSegment = tabs.flatMap((tab) => tab.segments).find((segment) => segment.id === hoveredSegmentId) ?? null;
  const highlightedSegment = hoveredSegment ?? selectedSegment ?? null;

  const restoreCompared = useEffectEvent((picks: StravaPick[]) => entrants.addStravaRaces(picks));

  useEffect(() => {
    const picks = comparedToRestore.current;
    if (!openRace?.stravaActivityId || picks.length === 0) return;
    comparedToRestore.current = [];
    restoreCompared(picks);
  }, [openRace]);

  /** Set while a race is opened with others to compare it with, until it's on screen for them to be lined up against. */
  const racesToAdd = useRef<LoadedRace[]>([]);

  function openSet({ race, others }: ReviewSet) {
    racesToAdd.current = others;
    showRace(race, race.name, race.stravaActivityId);
  }

  const addWaitingRaces = useEffectEvent(() => {
    const races = racesToAdd.current;
    racesToAdd.current = [];
    if (races.length > 0) entrants.addRaces(races.map((race) => ({ race })));
  });
  useEffect(() => {
    if (openRace) addWaitingRaces();
  }, [openRace]);

  const openWaitingSet = useEffectEvent(() => {
    const waiting = takeReviewSet();
    if (waiting) openSet(waiting);
  });
  // Runs each time the page is shown, not only the first, since Next keeps it in the background between visits.
  useEffect(() => openWaitingSet(), []);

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
    if (!openRace || courseId == null || libraryCourses.length === 0) return;
    courseIdToRestore.current = null;
    restoreCourse(libraryCourses.find((listing) => listing.id === courseId));
  }, [openRace, libraryCourses]);

  // A course that no longer fits, or left the library, just leaves the compared race on watch distance.
  const restoreComparedCourse = useEffectEvent((restored: RaceEntrant, listing: LibraryCourseListing | undefined) => {
    if (listing) entrants.pickCourse(restored.id, fetchLibraryCourse(entrantRace(restored).race.track, listing));
  });

  useEffect(() => {
    if (libraryCourses.length === 0) return;
    for (const restored of reloadableEntrants) {
      const courseId = comparedCoursesToRestore.current.get(restored.race.stravaActivityId!);
      if (courseId == null) continue;
      comparedCoursesToRestore.current.delete(restored.race.stravaActivityId!);
      restoreComparedCourse(restored, libraryCourses.find((listing) => listing.id === courseId));
    }
  }, [reloadableEntrants, libraryCourses]);

  function finishCourseWhereRunStopped() {
    raceCourse.finishWhereRunStopped();
    changeSelection(null);
  }

  /** Starts a race at its defaults, or at `savedView` when the link that opened it describes one. */
  function resetView(track: TrackPoint[], savedView: ViewState = {}) {
    const nextRaceType = savedView.raceType ?? detectRaceType(track);
    const nextDistanceMode = savedView.distanceMode ?? defaultDistanceMode(nextRaceType, distanceMode);
    // Only a library course can be fetched again; an uploaded one went with the page, and a selection
    // measured along it would point elsewhere on watch distance.
    const isCourseLost = nextDistanceMode === "course" && !savedView.courseId;
    const restoredSelection = isCourseLost ? null : (savedView.selection ?? null);
    setRaceType(nextRaceType);
    setActiveTabId(null);
    raceCourse.reset();
    setDistanceMode(isCourseLost ? "watch" : nextDistanceMode);
    changeSelection(restoredSelection);
    setZoomRange(savedView.isZoomed ? restoredSelection : null);
  }

  // A cropped race is a different length, so its type, course and selection start over, and again once it's whole.
  if (openRace && entrants.crop !== viewedCrop) {
    setViewedCrop(entrants.crop);
    resetView(openRace.track);
  }

  function showRace(parsedRace: ParsedRace, name: string, stravaActivityId?: number) {
    const savedView = hasReadViewFromUrl.current ? {} : decodeViewState(window.location.hash);
    hasReadViewFromUrl.current = true;
    setLoadedRace({ ...parsedRace, name, stravaActivityId });
    // A comparison was checked against the previous race's course, which this one may not share,
    // and a ghost's target time was set for the previous race's distance.
    entrants.clear();
    setViewedCrop(null);
    resetView(parsedRace.track, savedView);
    courseIdToRestore.current = savedView.distanceMode === "course" ? (savedView.courseId ?? null) : null;
    const savedSettings = (id: number) => savedView.compared?.[id] ?? savedView.compared?.[ANY_COMPARED_RACE];
    comparedToRestore.current = comparedToRestore.current.map((pick) => ({ ...pick, routeMode: savedSettings(pick.id)?.routeMode }));
    comparedCoursesToRestore.current = new Map(
      comparedToRestore.current.flatMap(({ id }) => {
        const courseId = savedSettings(id)?.courseId;
        return courseId ? [[id, courseId] as const] : [];
      }),
    );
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

  const isAlreadyOpen = useEffectEvent((activityId: number) => loadedRace?.stravaActivityId === activityId);

  useEffect(() => {
    // Coming back to this page runs this again, and showing the race afresh would drop what it's compared with.
    if (stravaActivityId == null || isAlreadyOpen(stravaActivityId)) return;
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
      {isLoadingStrava && <p className="text-sm text-muted">Loading from Strava…</p>}
      {loadError && !isLoadingStrava && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-red-600 dark:text-red-400">{loadError.message}</p>
          {loadError.needsReconnect && <ConnectWithStrava />}
        </div>
      )}
    </>
  );

  if (!openRace || !analysis) {
    return (
      <StartScreen>
        <div className="flex flex-col gap-6">
          <StartChooser athlete={athlete} onDisconnect={disconnect} onFile={handleFile} isCollapsible={false} isOpen onOpenChange={() => {}} />
          {loadStatus}
        </div>
      </StartScreen>
    );
  }

  const watchDistanceM = openRace.track[openRace.track.length - 1].distanceM;
  /** Each race's course and weather sit beside it while races are compared, rather than in the header. */
  const hasRaceDetails = comparison != null && (compared != null || comparisons.length > 1);
  const standings = isSameTime && visibleCursor ? standingsAt(analysis.measuredTrack, comparisons, visibleCursor.elapsedSec) : null;
  const raceMarks = new Map<string, RaceMark>([
    [OPEN_RACE_ID, { label: comparison?.referenceLabel ?? "", colorVar: REFERENCE_COLOR_VAR }],
    ...comparisons.map(({ id, label, colorVar }) => [id, { label, colorVar }] as const),
  ]);
  /**
   * The compared race can be snapped onto a course of its own unless it's already measured along this race's
   * course, or played backwards along it.
   */
  // Compared over a shared stretch, the other race isn't measured along this race's course, so it keeps its own choice.
  const isOnThisCourse = isCourseMode && comparison?.isSameCourse === true && !comparison.sharedRange;
  const hasOwnCourseChoice = entrant?.kind === "race" && compared != null && !entrant.isReversed && !isOnThisCourse;
  const referenceCourseStatus = (
    <CourseStatus
      units={units}
      courseName={isCourseMode && course ? course.name : null}
      libraryCourseName={raceCourse.libraryMatch?.name ?? null}
      distanceError={watchDistanceError(raceType, openRace.track[openRace.track.length - 1].distanceM)}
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
      courseName={compared.courseFit?.snap ? compared.courseFit.course.name : null}
      libraryCourseName={comparedLibraryMatch?.name ?? null}
      distanceError={watchDistanceError(compared.raceType, compared.race.track[compared.race.track.length - 1].distanceM)}
      shortOfFinishM={compared.courseFit?.snap?.shortOfFinishM ?? 0}
      problem={entrant.courseChoice.problem}
      onCourseFile={async (file) => entrants.pickCourse(entrant.id, readCourse(compared.race.track, await file.text(), raceNameFromFile(file.name)))}
      onUseLibraryCourse={() => comparedLibraryMatch && entrants.pickCourse(entrant.id, fetchLibraryCourse(compared.race.track, comparedLibraryMatch))}
      onUseWatchDistance={() => entrants.updateCourse(entrant.id, () => NO_COURSE)}
      onFinishWhereRunStopped={() => entrants.updateCourse(entrant.id, (choice) => finishedWhereRunStopped(choice, compared.race.track))}
      onClearProblem={() => entrants.updateCourse(entrant.id, withoutProblem)}
    />
  ) : isOnThisCourse && course ? (
    <CourseName name={course.name} />
  ) : null;
  const chips = comparisons.map((shown) => ({
    id: shown.id,
    label: shown.label,
    name: shown.name,
    colorVar: shown.colorVar,
    totals: comparisonTotals(shown, analysis.measuredTrack, analysis.totalSec, units),
  }));
  const hasGhost = entrants.entrants.some(({ kind }) => kind === "ghost");
  // Start from the actual time rounded down to the minute: a target just ahead of this run.
  const startGhost = () => entrants.setGhost({ targetSec: Math.floor(analysis.totalSec / 60) * 60, strategy: "even-pace", negativeSplitSec: 60 });
  const comparedRaces = entrants.entrants.flatMap((other) => (other.kind === "race" ? [other.race] : []));
  /** The focused race and the open one change places. A ghost's target was set for the race it leaves, so it goes. */
  const swapOpenRace =
    entrant?.kind === "race" && loadedRace
      ? () => openSet({ race: entrant.race, others: [loadedRace, ...comparedRaces.filter((race) => race !== entrant.race)] })
      : undefined;
  const ghostControls = entrant?.kind === "ghost" && (
    <GhostControls plan={entrant.plan} onPlanChange={entrants.setGhost} canPaceByEffort={!isTrackRace(raceType)} />
  );
  const header = (
    <>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="text-sm font-bold tracking-tight text-muted">Race splits</span>
        <h1 className="text-lg font-semibold">{openRace.name}</h1>
        {openRace.stravaActivityId && (
          <a
            href={`https://www.strava.com/activities/${openRace.stravaActivityId}`}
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
                {!hasRaceDetails && <RaceWeather race={openRace} />}
        <div className="ml-auto flex gap-4 text-sm text-zinc-600 dark:text-zinc-400">
          <Link
            href={openRace.stravaActivityId ? `/plan?strava=${openRace.stravaActivityId}` : "/plan"}
            onClick={() => setPlanSource({ kind: "race", race: openRace })}
            className="underline underline-offset-2"
          >
            Make a plan from this race
          </Link>
          <Link href="/compare" onClick={() => addComparedRaces([loadedRace ?? openRace, ...comparedRaces])} className="underline underline-offset-2">
            {comparedRaces.length > 0 ? "Summarise" : "Compare over time"}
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
        {raceType === "trail" && <GaitSummary analysis={analysis} race={openRace} />}
      </div>
      {!hasRaceDetails && (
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
        reference={{ label: comparison?.referenceLabel ?? "", name: openRace.name, seconds: analysis.totalSec }}
        chips={chips}
        focused={chips.find(({ id }) => id === entrant?.id) ?? null}
        onFocus={entrants.focus}
        onRemove={entrants.remove}
        onRename={entrants.rename}
        onClear={entrants.clear}
        onSwap={swapOpenRace}
        isFull={entrants.isFull}
        addActions={{
          onFiles: entrants.addFiles,
          onCompareStrava: athlete ? () => setIsCompareDialogOpen(true) : undefined,
          onStartGhost: hasGhost ? undefined : startGhost,
        }}
        weather={hasRaceDetails ? { reference: <RaceWeather race={openRace} />, other: compared && <RaceWeather race={compared.race} /> } : null}
        courses={hasRaceDetails ? { reference: referenceCourseStatus, other: ghostControls || comparisonCourseStatus } : null}
        isReversed={entrant?.kind === "race" && entrant.isReversed}
        cropped={{
          reference: entrants.crop != null,
          comparison: entrant?.kind === "race" && entrant.shared?.mode === "crop" && entrant.shared.route.comparison != null,
        }}
        modeControl={
          <>
            {entrant?.kind === "race" && entrant.shared && (
              <ComparisonModeSelect
                options={sharedRouteModeOptions(entrant.shared.route, openRace.name, nameBesideOthers(entrant.race), entrants.entrants.length === 1)}
                mode={entrant.shared.mode}
                onChange={(mode) => entrants.setSharedRouteMode(entrant, mode)}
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
      />
      {!hasRaceDetails && ghostControls}
      {entrants.isLoading && <p className="text-sm text-muted">Loading from Strava…</p>}
      {entrants.question && (
        <RouteQuestionPrompt
          key={raceKey(entrants.question.race)}
          question={entrants.question}
          referenceName={openRace.name}
          isOnlyEntrant={entrants.isOnlyQuestion}
          units={units}
          onChoose={entrants.answerQuestion}
          onSkip={entrants.skipQuestion}
        />
      )}
      {entrants.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {entrants.error}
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
            key={raceKey(openRace)}
            tabs={tabs}
            activeTab={activeTab}
            onActiveTabChange={setActiveTabId}
            units={units}
            paceUnit={paceUnit}
            comparisons={comparisons}
            comparison={comparison}
            onFocusComparison={entrants.focus}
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
          <>
            <RouteMap
              key={raceKey(openRace)}
              measuredTrack={analysis.measuredTrack}
              onReset={resetMap}
              hasViewToReset={selection != null || zoomRange != null}
              resetCount={mapResetCount}
              highlightedSegment={highlightedSegment}
              isHighlightSelected={selectedSegment != null && (hoveredSegment == null || isSameRange(hoveredSegment, selectedSegment))}
              raceName={openRace.name}
              comparisons={comparisons}
              focusedId={entrant?.id ?? null}
              hoveredDistanceM={visibleCursor?.distanceM ?? null}
              comparisonCursors={visibleCursor ? cursorsOf(comparisons, visibleCursor, compareBy) : []}
              focusRange={mapFocusRange ?? zoomRange}
              isLeftCovered={isSameTime}
            />
            {isSameTime && (
              // Above Leaflet's panes, beside its zoom buttons, and on a phone below the map styles.
              <div className="absolute left-12 top-11 z-[1000] sm:top-2">
                <ReplayPanel replay={replay} onToggle={toggleReplay} shownSec={visibleCursor ? visibleCursor.elapsedSec - analysis.measuredTrack[0].elapsedSec : null}>
                  {standings && <Standings standings={standings} raceById={raceMarks} />}
                </ReplayPanel>
              </div>
            )}
          </>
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
                  comparisons={comparisons}
                  comparison={comparison}
                  sameTimes={sameTimes}
                  raceName={openRace.name}
                  cursor={visibleCursor}
                  isCursorReplay={visibleCursor != null && visibleCursor === replayCursor}
                  onCursorChange={(moment) => !replay.isPlaying && setCursor(moment)}
                  onPickMoment={isSameTime ? moveReplayTo : undefined}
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
            startMs: openRace.startMs,
            distanceM: openRace.track[openRace.track.length - 1].distanceM,
            start: firstPosition(openRace.track),
            stravaActivityId: openRace.stravaActivityId,
          }}
          room={MAX_RACES - 1 - entrants.entrants.length}
          onPick={(activities) => {
            setIsCompareDialogOpen(false);
            entrants.addStravaRaces(activities);
          }}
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
