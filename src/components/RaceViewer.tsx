"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { analyzeRace, detectRaceType, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import { selectionSegment, type DistanceRange } from "@/lib/analysis/selection";
import { CHART_STEP_M, chartSamples, smoothSamples } from "@/lib/chart/chartSamples";
import { formatDuration } from "@/lib/format";
import { formatDistance, type Units } from "@/lib/units";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import type { ParsedRace } from "@/lib/track";
import { decodeViewState, encodeViewState } from "@/lib/viewState";
import { buildComparison } from "@/lib/compare/comparison";
import { ghostTrack, type GhostPlan } from "@/lib/compare/ghost";
import { ChartToolbar } from "./ChartToolbar";
import { ComparisonPicker } from "./ComparisonPicker";
import { GhostControls, ghostName } from "./GhostControls";
import { PANEL_LABELS, RaceChart, type PanelKey } from "./RaceChart";
import { RaceControls } from "./RaceControls";
import { HalvesSummary } from "./HalvesSummary";
import { SegmentTable, type SegmentTab } from "./SegmentTable";
import { ShortcutHelp } from "./ShortcutHelp";
import { StartChooser } from "./StartChooser";
import { TrailSummary } from "./TrailSummary";
import { useGlobalShortcuts } from "./useGlobalShortcuts";
import { useStoredState } from "./useStoredState";

// Leaflet reads `window` when imported, so the map can only render in the browser.
const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse rounded-lg bg-zinc-100 lg:h-[560px] dark:bg-zinc-900" />,
});

const SMOOTHING_WINDOW_M = 100;
const SMOOTHING_RADIUS = Math.round(SMOOTHING_WINDOW_M / CHART_STEP_M / 2);

type LoadedRace = ParsedRace & { name: string; stravaActivityId?: number };

const raceNameFromFile = (fileName: string) => fileName.replace(/\.(fit|gpx)$/i, "");

// Remounts the table and map, resetting their scroll and zoom, when a different race loads.
const raceKey = (race: LoadedRace) => String(race.stravaActivityId ?? race.name);

const isUnits = (value: unknown): value is Units => value === "km" || value === "mi";
const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isPanelKeys = (value: unknown): value is PanelKey[] =>
  Array.isArray(value) && value.every((key) => PANEL_LABELS.some((panel) => panel.key === key));

export function RaceViewer() {
  const [loadedRace, setLoadedRace] = useState<LoadedRace | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [raceType, setRaceType] = useState<RaceType>("half");
  const [distanceMode, setDistanceMode] = useState<DistanceMode>("watch");
  const [hoveredSegmentId, setHoveredSegmentId] = useState<string | null>(null);
  const [hoveredDistanceM, setHoveredDistanceM] = useState<number | null>(null);
  const [isChartSmoothed, setIsChartSmoothed] = useStoredState("smooth", false, isBoolean);
  const [units, setUnits] = useStoredState<Units>("units", "km", isUnits);
  const [isTableCollapsed, setIsTableCollapsed] = useState(false);
  const [selection, setSelection] = useState<DistanceRange | null>(null);
  const [zoomRange, setZoomRange] = useState<DistanceRange | null>(null);
  const [hiddenPanels, setHiddenPanels] = useStoredState<PanelKey[]>("hiddenPanels", [], isPanelKeys);
  const [isShortcutHelpOpen, setIsShortcutHelpOpen] = useState(false);
  const [comparisonRace, setComparisonRace] = useState<LoadedRace | null>(null);
  const [ghostPlan, setGhostPlan] = useState<GhostPlan | null>(null);
  const [isChooserOpen, setIsChooserOpen] = useState(false);
  /** The URL hash describes the view of a race; only the first file loaded after opening the page restores it. */
  const hasReadViewFromUrl = useRef(false);

  useEffect(() => {
    if (!loadedRace) return;
    const hash = encodeViewState({ raceType, distanceMode, selection: selection ?? undefined, isZoomed: zoomRange != null });
    window.history.replaceState(null, "", `${window.location.pathname}${hash ? `#${hash}` : ""}`);
  }, [loadedRace, raceType, distanceMode, selection, zoomRange]);

  function changeSelection(nextSelection: DistanceRange | null) {
    setSelection(nextSelection);
    if (!nextSelection) setZoomRange(null);
  }

  function toggleZoom() {
    setZoomRange(zoomRange ? null : selection);
  }

  function togglePanel(panel: PanelKey) {
    setHiddenPanels((hidden) => (hidden.includes(panel) ? hidden.filter((key) => key !== panel) : [...hidden, panel]));
  }

  useGlobalShortcuts({
    s: () => setIsChartSmoothed((isSmoothed) => !isSmoothed),
    z: toggleZoom,
    "?": () => setIsShortcutHelpOpen((isOpen) => !isOpen),
    Escape: () => (isShortcutHelpOpen ? setIsShortcutHelpOpen(false) : changeSelection(null)),
    ...Object.fromEntries(PANEL_LABELS.map(({ key }, index) => [String(index + 1), () => togglePanel(key)])),
  });

  const analysis = useMemo(
    () => loadedRace && analyzeRace(loadedRace.track, raceType, distanceMode, units, loadedRace.laps),
    [loadedRace, raceType, distanceMode, units],
  );
  const samples = useMemo(() => {
    if (!analysis) return null;
    const rawSamples = chartSamples(analysis.measuredTrack);
    return isChartSmoothed ? smoothSamples(rawSamples, SMOOTHING_RADIUS) : rawSamples;
  }, [analysis, isChartSmoothed]);
  const comparison = useMemo(() => {
    if (!analysis || (!comparisonRace && !ghostPlan)) return null;
    const built = ghostPlan
      ? {
          // The ghost runs this race's own course, so lining up by distance is exact.
          ...buildComparison(
            analysis.measuredTrack,
            ghostTrack(analysis.measuredTrack, ghostPlan, analysis.profile),
            ghostName(ghostPlan),
            "distance",
          ),
          note: "Runs this race's course at the planned pace",
        }
      : buildComparison(
          analysis.measuredTrack,
          analyzeRace(comparisonRace!.track, detectRaceType(comparisonRace!.track), "watch").measuredTrack,
          comparisonRace!.name,
        );
    return isChartSmoothed ? { ...built, samples: smoothSamples(built.samples, SMOOTHING_RADIUS) } : built;
  }, [analysis, comparisonRace, ghostPlan, isChartSmoothed]);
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
            footer: <HalvesSummary halves={analysis.halves} />,
          },
        ]
      : [];
    // A single lap is just the whole race.
    const laps: SegmentTab[] = analysis.laps.length > 1 ? [{ id: "laps", label: "Watch laps", segments: analysis.laps }] : [];
    const climbs = [...analysis.climbs, ...analysis.descents];
    const climbTabs: SegmentTab[] = climbs.length > 0 ? [{ id: "climbs", label: "Climbs", segments: climbs }] : [];
    const stopTabs: SegmentTab[] =
      analysis.stops.length > 0 ? [{ id: "stops", label: "Stops", segments: analysis.stops }] : [];
    const allTabs = [
      ...highlights,
      { id: "splits", label: units === "km" ? "Km splits" : "Mile splits", segments: analysis.splits },
      ...laps,
      ...climbTabs,
      ...stopTabs,
    ];
    // The selection stays pinned above the rows whichever tab is open.
    return selectedSegment ? allTabs.map((tab) => ({ ...tab, segments: [selectedSegment, ...tab.segments] })) : allTabs;
  }, [analysis, units, selectedSegment]);
  const highlightedSegment =
    tabs.flatMap((tab) => tab.segments).find((segment) => segment.id === hoveredSegmentId) ?? selectedSegment ?? null;

  async function handleComparisonFile(file: File) {
    try {
      setComparisonRace({ ...parseTrackFile(file.name, await file.arrayBuffer()), name: raceNameFromFile(file.name) });
      setGhostPlan(null);
      setParseError(null);
    } catch (error) {
      setParseError(error instanceof TrackParseError ? error.message : "Could not read this file.");
    }
  }

  function showRace(parsedRace: ParsedRace, name: string, stravaActivityId?: number) {
    const savedView = hasReadViewFromUrl.current ? {} : decodeViewState(window.location.hash);
    hasReadViewFromUrl.current = true;
    setLoadedRace({ ...parsedRace, name, stravaActivityId });
    setRaceType(savedView.raceType ?? detectRaceType(parsedRace.track));
    if (savedView.distanceMode) setDistanceMode(savedView.distanceMode);
    setSelection(savedView.selection ?? null);
    setZoomRange(savedView.isZoomed && savedView.selection ? savedView.selection : null);
    setParseError(null);
    setIsChooserOpen(false);
  }

  async function handleFile(file: File) {
    try {
      showRace(parseTrackFile(file.name, await file.arrayBuffer()), raceNameFromFile(file.name));
    } catch (error) {
      setParseError(error instanceof TrackParseError ? error.message : "Could not read this file.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <StartChooser
        onFile={handleFile}
        isCollapsible={loadedRace != null}
        isOpen={isChooserOpen}
        onOpenChange={setIsChooserOpen}
      />
      {parseError && <p className="text-sm text-red-600 dark:text-red-400">{parseError}</p>}

      {loadedRace && analysis && (
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold">{loadedRace.name}</h2>
            <p className="tabular-nums text-zinc-600 dark:text-zinc-400">
              {formatDuration(analysis.totalSec)}
              {raceType === "trail" && ` · moving ${formatDuration(analysis.movingSec)}`} · {formatDistance(analysis.totalDistanceM, units)} {units}
              {analysis.ascentM > 0 && ` · +${Math.round(analysis.ascentM)} m / −${Math.round(analysis.descentM)} m`}
            </p>
          </div>
          {raceType === "trail" && <TrailSummary analysis={analysis} race={loadedRace} />}
          <RaceControls
            raceType={raceType}
            onRaceTypeChange={setRaceType}
            distanceMode={distanceMode}
            onDistanceModeChange={(mode) => {
              // Official mode rescales distances, so a selection made in the other mode would point elsewhere.
              setDistanceMode(mode);
              changeSelection(null);
            }}
            units={units}
            onUnitsChange={setUnits}
            watchDistanceM={loadedRace.track[loadedRace.track.length - 1].distanceM}
          />
          <ComparisonPicker
            comparisonName={comparison?.name ?? null}
            finalAheadSec={comparison?.delta.length ? comparison.delta[comparison.delta.length - 1].deltaSec : null}
            onFile={handleComparisonFile}
            onStartGhost={() => {
              setComparisonRace(null);
              // Start from the actual time rounded down to the minute: a target just ahead of this run.
              setGhostPlan({ targetSec: Math.floor(analysis.totalSec / 60) * 60, strategy: "even-pace", negativeSplitSec: 60 });
            }}
            onRemove={() => {
              setComparisonRace(null);
              setGhostPlan(null);
            }}
          />
          {ghostPlan && <GhostControls plan={ghostPlan} onPlanChange={setGhostPlan} />}
          {/* Collapsing the table hands its column to the map. */}
          <div className={`grid items-start gap-6 ${isTableCollapsed ? "" : "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"}`}>
            <SegmentTable
              key={raceKey(loadedRace)}
              tabs={tabs}
              units={units}
              comparison={comparison}
              isCollapsed={isTableCollapsed}
              onCollapsedChange={setIsTableCollapsed}
              hoveredSegmentId={hoveredSegmentId}
              onHoverSegment={setHoveredSegmentId}
            />
            <div className={isTableCollapsed ? "" : "lg:sticky lg:top-4"}>
              <RouteMap
                key={raceKey(loadedRace)}
                measuredTrack={analysis.measuredTrack}
                highlightedSegment={highlightedSegment}
                hoveredDistanceM={hoveredDistanceM}
                focusRange={zoomRange}
              />
            </div>
          </div>
          {samples && (
            <ChartToolbar
              units={units}
              selection={selection}
              isZoomed={zoomRange != null}
              onToggleZoom={toggleZoom}
              onClearSelection={() => changeSelection(null)}
              hiddenPanels={hiddenPanels}
              onTogglePanel={togglePanel}
              isSmoothed={isChartSmoothed}
              onSmoothedChange={setIsChartSmoothed}
              smoothingWindowM={SMOOTHING_WINDOW_M}
              onShowShortcuts={() => setIsShortcutHelpOpen(true)}
            />
          )}
          {samples && (
            <RaceChart
              samples={samples}
              units={units}
              highlightedSegment={highlightedSegment}
              selection={selection}
              onSelectionChange={changeSelection}
              zoomRange={zoomRange}
              onZoomChange={setZoomRange}
              hiddenPanels={hiddenPanels}
              comparison={comparison}
              raceName={loadedRace.name}
              hoveredDistanceM={hoveredDistanceM}
              onHoverDistance={setHoveredDistanceM}
            />
          )}
        </section>
      )}
      {isShortcutHelpOpen && <ShortcutHelp onClose={() => setIsShortcutHelpOpen(false)} />}
    </div>
  );
}
