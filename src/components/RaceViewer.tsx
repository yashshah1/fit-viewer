"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { analyzeRace, detectRaceType, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import { CHART_STEP_M, chartSamples, smoothSamples } from "@/lib/chart/chartSamples";
import { formatDuration } from "@/lib/format";
import { formatDistance, type Units } from "@/lib/units";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import type { ParsedRace } from "@/lib/track";
import { RaceChart } from "./RaceChart";
import { RaceControls } from "./RaceControls";
import { HalvesSummary } from "./HalvesSummary";
import { SegmentTable, type SegmentTab } from "./SegmentTable";
import { TrackDropzone } from "./TrackDropzone";

// Leaflet reads `window` when imported, so the map can only render in the browser.
const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse rounded-lg bg-zinc-100 lg:h-[560px] dark:bg-zinc-900" />,
});

const SMOOTHING_WINDOW_M = 100;
const SMOOTHING_RADIUS = Math.round(SMOOTHING_WINDOW_M / CHART_STEP_M / 2);

type LoadedRace = ParsedRace & { fileName: string };

export function RaceViewer() {
  const [loadedRace, setLoadedRace] = useState<LoadedRace | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [raceType, setRaceType] = useState<RaceType>("half");
  const [distanceMode, setDistanceMode] = useState<DistanceMode>("watch");
  const [hoveredSegmentId, setHoveredSegmentId] = useState<string | null>(null);
  const [hoveredDistanceM, setHoveredDistanceM] = useState<number | null>(null);
  const [isChartSmoothed, setIsChartSmoothed] = useState(false);
  const [units, setUnits] = useState<Units>("km");
  const [isTableCollapsed, setIsTableCollapsed] = useState(false);

  const analysis = useMemo(
    () => loadedRace && analyzeRace(loadedRace.track, raceType, distanceMode, units, loadedRace.laps),
    [loadedRace, raceType, distanceMode, units],
  );
  const samples = useMemo(() => {
    if (!analysis) return null;
    const rawSamples = chartSamples(analysis.measuredTrack);
    return isChartSmoothed ? smoothSamples(rawSamples, SMOOTHING_RADIUS) : rawSamples;
  }, [analysis, isChartSmoothed]);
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
    return [
      ...highlights,
      { id: "splits", label: units === "km" ? "Km splits" : "Mile splits", segments: analysis.splits },
      ...laps,
    ];
  }, [analysis, units]);
  const highlightedSegment =
    tabs.flatMap((tab) => tab.segments).find((segment) => segment.id === hoveredSegmentId) ?? null;

  async function handleFile(file: File) {
    try {
      const parsedRace = parseTrackFile(file.name, await file.arrayBuffer());
      setLoadedRace({ ...parsedRace, fileName: file.name });
      setRaceType(detectRaceType(parsedRace.track));
      setParseError(null);
    } catch (error) {
      setParseError(error instanceof TrackParseError ? error.message : "Could not read this file.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <TrackDropzone onFile={handleFile} />
      {parseError && <p className="text-sm text-red-600 dark:text-red-400">{parseError}</p>}

      {loadedRace && analysis && (
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold">{loadedRace.fileName.replace(/\.(fit|gpx)$/i, "")}</h2>
            <p className="tabular-nums text-zinc-600 dark:text-zinc-400">
              {formatDuration(analysis.totalSec)} · {formatDistance(analysis.totalDistanceM, units)} {units}
              {analysis.ascentM > 0 && ` · +${Math.round(analysis.ascentM)} m / −${Math.round(analysis.descentM)} m`}
            </p>
          </div>
          <RaceControls
            raceType={raceType}
            onRaceTypeChange={setRaceType}
            distanceMode={distanceMode}
            onDistanceModeChange={setDistanceMode}
            units={units}
            onUnitsChange={setUnits}
            watchDistanceM={loadedRace.track[loadedRace.track.length - 1].distanceM}
          />
          {/* Collapsing the table hands its column to the map. */}
          <div className={`grid items-start gap-6 ${isTableCollapsed ? "" : "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"}`}>
            <SegmentTable
              key={loadedRace.fileName}
              tabs={tabs}
              units={units}
              isCollapsed={isTableCollapsed}
              onCollapsedChange={setIsTableCollapsed}
              hoveredSegmentId={hoveredSegmentId}
              onHoverSegment={setHoveredSegmentId}
            />
            <div className={isTableCollapsed ? "" : "lg:sticky lg:top-4"}>
              <RouteMap
                key={loadedRace.fileName}
                measuredTrack={analysis.measuredTrack}
                highlightedSegment={highlightedSegment}
                hoveredDistanceM={hoveredDistanceM}
              />
            </div>
          </div>
          {samples && (
            <label className="-mb-3 flex items-center gap-2 self-end text-sm text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={isChartSmoothed}
                onChange={(event) => setIsChartSmoothed(event.target.checked)}
                className="accent-zinc-900 dark:accent-zinc-100"
              />
              Smooth chart ({SMOOTHING_WINDOW_M} m average)
            </label>
          )}
          {samples && (
            <RaceChart
              samples={samples}
              units={units}
              highlightedSegment={highlightedSegment}
              hoveredDistanceM={hoveredDistanceM}
              onHoverDistance={setHoveredDistanceM}
            />
          )}
        </section>
      )}
    </div>
  );
}
