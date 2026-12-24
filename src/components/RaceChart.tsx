"use client";

import "./chart.css";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import type { Segment, Span } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import { distanceAtBarTime, timeAtBarDistance } from "@/lib/chart/barTimeline";
import { blendSamples, type ChartSample } from "@/lib/chart/chartSamples";
import { alignmentNote, comparisonTimeForSpan, type Comparison } from "@/lib/compare/comparison";
import { niceTicks, durationTicks, robustExtent } from "@/lib/chart/scale";
import { pannedRange, zoomedRange } from "@/lib/chart/zoom";
import { formatDuration } from "@/lib/format";
import { formatDistance, formatPace, METRES_PER_UNIT, paceInUnits, type PaceUnit, type Units } from "@/lib/units";

type Props = {
  samples: ChartSample[];
  units: Units;
  paceUnit: PaceUnit;
  highlightedSegment: Segment | null;
  selection: DistanceRange | null;
  onSelectionChange: (selection: DistanceRange | null) => void;
  zoomRange: DistanceRange | null;
  onZoomChange: (zoomRange: DistanceRange | null) => void;
  hiddenPanels: PanelKey[];
  /** A second race drawn against this one; its samples are already on this race's distance axis. */
  comparison: Comparison | null;
  raceName: string;
  hoveredDistanceM: number | null;
  onHoverDistance: (distanceM: number | null) => void;
  /** Rows to draw as one bar each instead of lines, such as laps; null draws lines. */
  bars: Segment[] | null;
  onHoverSegment: (segmentId: string | null) => void;
  /**
   * A beer mile's beers and laps. A beer takes time but covers no distance, so when these are given the chart
   * is laid out along the race clock, and `samples` must sit on a time grid.
   */
  clockLegs: Segment[] | null;
};

/** "form" shows step length and ground contact, a panel each, because they're read together. */
export type PanelKey = "pace" | "elevation" | "heartRate" | "power" | "form";
export type ChartStyle = "line" | "bars";

/** In display order; keys 1–5 toggle them in this order. Elevation is the grey backdrop behind every panel. */
export const PANEL_LABELS: { key: PanelKey; label: string }[] = [
  { key: "pace", label: "Pace" },
  { key: "elevation", label: "Elevation" },
  { key: "heartRate", label: "Heart rate" },
  { key: "power", label: "Power" },
  { key: "form", label: "Form" },
];

type Panel = {
  key: PanelKey | "delta";
  title: string;
  value: (sample: ChartSample) => number | undefined;
  /** The bar's height in bar mode; panels without one keep their line. */
  barValue?: (segment: Segment) => number | undefined;
  format: (value: number) => string;
  /** Pace reads faster-is-higher, the opposite of its numeric order. */
  inverted?: boolean;
  extent: (values: number[]) => [number, number];
  ticks: (min: number, max: number) => number[];
  /** Overlay the comparison race on this panel. */
  comparable?: boolean;
};

/** Standing still to drink says nothing about pace or power, so a beer's bar is a band showing its time instead. */
const isBeer = (segment: Segment) => segment.beerMileLeg === "beer";

const panelsFor = (paceUnit: PaceUnit): Panel[] => [
  {
    key: "pace",
    title: `Pace /${paceUnit}`,
    value: (s) => (s.paceSecPerKm == null ? undefined : paceInUnits(s.paceSecPerKm, paceUnit)),
    barValue: (segment) => (isBeer(segment) ? undefined : paceInUnits(segment.paceSecPerKm, paceUnit)),
    format: (v) => formatPace(v, paceUnit),
    inverted: true,
    comparable: true,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => durationTicks(min, max, 3),
  },
  {
    key: "heartRate",
    title: "Heart rate bpm",
    value: (s) => s.heartRateBpm,
    barValue: (segment) => segment.avgHeartRateBpm,
    format: (v) => `${Math.round(v)} bpm`,
    comparable: true,
    extent: (values) => pad(robustExtent(values, 0.005), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
  {
    key: "power",
    title: "Power W",
    value: (s) => s.powerW,
    barValue: (segment) => (isBeer(segment) ? undefined : segment.avgPowerW),
    format: (v) => `${Math.round(v)} W`,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
  {
    key: "form",
    title: "Step length m",
    value: (s) => s.stepLengthM,
    barValue: (segment) => (isBeer(segment) ? undefined : segment.avgStepLengthM),
    format: (v) => `${v.toFixed(2)} m`,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
  {
    key: "form",
    title: "Ground contact ms",
    value: (s) => s.groundContactMs,
    barValue: (segment) => (isBeer(segment) ? undefined : segment.avgGroundContactMs),
    format: (v) => `${Math.round(v)} ms`,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
];

/** Seconds ahead of the comparison race, read by course position; positive means this race was ahead. */
function deltaPanel(comparison: Comparison): Panel {
  const aheadSecByPosition = new Map(comparison.delta.map((point) => [Math.round(point.positionM), point.deltaSec]));
  return {
    key: "delta",
    title: `${comparison.referenceLabel} ahead of ${comparison.label} (s)`,
    value: (s) => aheadSecByPosition.get(Math.round(s.distanceM)),
    format: (v) => `${v >= 0 ? "+" : "−"}${formatDuration(Math.abs(v))}`,
    extent: (values) => pad([Math.min(0, ...values), Math.max(0, ...values)], 0.1, 10),
    ticks: (min, max) => niceTicks(min, max, 3),
  };
}

/**
 * The terrain fills the lower part of each panel so it sits behind the line rather than competing with it.
 * Its metres scale is labelled on the right; grid lines follow only the panel's own scale.
 */
const ELEVATION_SHARE_OF_PANEL = 0.55;
const MIN_ELEVATION_SPAN_M = 10;

function elevationDomain(altitudesM: number[]): [number, number] {
  const lowest = Math.min(...altitudesM);
  const span = Math.max(MIN_ELEVATION_SPAN_M, Math.max(...altitudesM) - lowest);
  return [lowest - span * 0.1, lowest + span / ELEVATION_SHARE_OF_PANEL];
}

const formatElevation = (altitudeM: number) => `${Math.round(altitudeM)} m`;

const MARGIN = { left: 48, right: 12, top: 22, bottom: 26 };
/** Room for the elevation labels on the right. */
const ELEVATION_AXIS_WIDTH = 34;
/** Panels share the pane's height, within these bounds; below the minimum the chart scrolls instead. */
const MIN_PANEL_HEIGHT = 64;
const MAX_PANEL_HEIGHT = 220;
const PANEL_GAP = 30;

const TRANSITION_MS = 350;
/** Space between neighbouring bars so each lap reads as its own block. */
const BAR_GAP_PX = 2;
const SHIFT_JUMP_SEC = 30;
/** Narrower beer bands drop their time label rather than spill onto the laps beside them. */
const BEER_LABEL_MIN_WIDTH_PX = 28;
/** How far below the lowest bar the panel extends, as a share of the bars' own range. */
const BAR_FLOOR_SHARE = 0.4;
/** Below this, a press-and-release is a click on the chart, not a drag. */
const MIN_DRAG_PX = 4;

export function RaceChart({
  samples: targetSamples,
  units,
  paceUnit,
  highlightedSegment,
  selection,
  onSelectionChange,
  zoomRange,
  onZoomChange,
  hiddenPanels,
  comparison,
  raceName,
  hoveredDistanceM,
  onHoverDistance,
  bars,
  onHoverSegment,
  clockLegs,
}: Props) {
  const allSamples = useTweenedSamples(targetSamples, TRANSITION_MS);
  const samples = zoomRange ? samplesInRange(allSamples, zoomRange) : allSamples;
  const dragStart = useRef<{ distanceM: number; clientX: number } | null>(null);
  const [draftSelection, setDraftSelection] = useState<DistanceRange | null>(null);
  // On a clock axis the pointer's time is kept here, since every moment of a beer shares one distance.
  const [pointerSec, setPointerSec] = useState<number | null>(null);
  const { ref: containerRef, element: containerElement, width, height: paneHeight } = useElementSize<HTMLDivElement>();
  const plotRef = useRef<SVGRectElement>(null);
  const latestZoom = useRef({ allSamples, zoomRange, onZoomChange });
  useEffect(() => {
    latestZoom.current = { allSamples, zoomRange, onZoomChange };
  });
  useWheelZoom(containerElement, plotRef, latestZoom);
  const clipIdPrefix = useId();

  const comparisonSamples = comparison && zoomRange ? samplesInRange(comparison.samples, zoomRange) : comparison?.samples;
  const panels = [...(comparison ? [deltaPanel(comparison)] : []), ...panelsFor(paceUnit)].filter(
    (panel) =>
      !(panel.key !== "delta" && hiddenPanels.includes(panel.key)) &&
      // Pace is always measured, though a beer mile leaves it blank through the beers.
      // The gap over a shared stretch is the point of comparing it, however little of this race the stretch covers.
      (panel.key === "pace" ||
        (panel.key === "delta" && comparison?.sharedRange != null) ||
        samples.filter((sample) => panel.value(sample) != null).length >= samples.length / 2),
  );
  if (width === 0 || panels.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div ref={containerRef} className="min-h-0 flex-1" />
      </div>
    );
  }

  const altitudesM = samples.map((sample) => sample.altitudeM).filter((altitudeM): altitudeM is number => altitudeM != null);
  const showsElevation = !hiddenPanels.includes("elevation") && altitudesM.length >= samples.length / 2;
  const [elevationMin, elevationMax] = showsElevation ? elevationDomain(altitudesM) : [0, 1];
  const plotWidth = width - MARGIN.left - MARGIN.right - (showsElevation ? ELEVATION_AXIS_WIDTH : 0);
  const fittedPanelHeight = (paneHeight - MARGIN.top - MARGIN.bottom - (panels.length - 1) * PANEL_GAP) / panels.length;
  const panelHeight = Math.floor(Math.min(MAX_PANEL_HEIGHT, Math.max(MIN_PANEL_HEIGHT, fittedPanelHeight)));
  const height = MARGIN.top + panels.length * (panelHeight + PANEL_GAP) - PANEL_GAP + MARGIN.bottom;
  const firstM = zoomRange?.startDistanceM ?? samples[0].distanceM;
  const lastM = zoomRange?.endDistanceM ?? samples[samples.length - 1].distanceM;
  const x = (distanceM: number) => MARGIN.left + ((distanceM - firstM) / (lastM - firstM)) * plotWidth;
  const [firstSec, lastSec] = clockLegs ? clockRange(clockLegs, zoomRange) : [0, 1];
  const xAtSec = (elapsedSec: number) => MARGIN.left + ((elapsedSec - firstSec) / (lastSec - firstSec)) * plotWidth;
  const sampleX = (sample: ChartSample) => (clockLegs ? xAtSec(sample.elapsedSec) : x(sample.distanceM));
  const spanX = (span: Span): [number, number] =>
    clockLegs ? [xAtSec(span.startSec), xAtSec(span.endSec)] : [x(span.startDistanceM), x(span.endDistanceM)];
  const rangeX = (range: DistanceRange): [number, number] =>
    clockLegs
      ? [xAtSec(timeAtBarDistance(clockLegs, range.startDistanceM, "start")), xAtSec(timeAtBarDistance(clockLegs, range.endDistanceM, "end"))]
      : [x(range.startDistanceM), x(range.endDistanceM)];
  const panelTop = (index: number) => MARGIN.top + index * (panelHeight + PANEL_GAP);

  const hoveredSample =
    hoveredDistanceM == null
      ? null
      : clockLegs
        ? nearestSampleAtSec(samples, pointerSec ?? timeAtBarDistance(clockLegs, hoveredDistanceM, "start"))
        : nearestSample(samples, hoveredDistanceM);
  const hoveredComparisonSample =
    hoveredSample && comparisonSamples?.length ? nearestSample(comparisonSamples, hoveredSample.distanceM) : null;
  const hoveredIndex = hoveredSample ? samples.indexOf(hoveredSample) : -1;
  const visibleBars =
    bars?.filter((bar) =>
      clockLegs ? bar.endSec > firstSec && bar.startSec < lastSec : bar.endDistanceM > firstM && bar.startDistanceM < lastM,
    ) ?? null;
  // In bar mode the hovered row stands in for a cursor, from the chart or from the table.
  const hoveredBar = visibleBars?.find((bar) => bar.id === highlightedSegment?.id) ?? null;
  /** The comparison's pace over the bar's stretch, marked on each pace bar. */
  const comparisonPace = (bar: Segment): number | undefined => {
    if (bar.endDistanceM <= bar.startDistanceM) return undefined;
    const otherSec = comparison && comparisonTimeForSpan(comparison, bar.startDistanceM, bar.endDistanceM);
    return otherSec == null ? undefined : paceInUnits(otherSec / ((bar.endDistanceM - bar.startDistanceM) / 1000), paceUnit);
  };

  function pointerFraction(event: MouseEvent<SVGRectElement>): number {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
  }

  function distanceAtPointer(event: MouseEvent<SVGRectElement>): number {
    const fraction = pointerFraction(event);
    if (clockLegs) return distanceAtBarTime(clockLegs, firstSec + fraction * (lastSec - firstSec));
    return nearestSample(samples, firstM + fraction * (lastM - firstM)).distanceM;
  }

  /** Found by time on a clock axis, since a beer and the laps either side of it meet at one distance. */
  function barAtPointer(event: MouseEvent<SVGRectElement>): Segment | null {
    if (clockLegs) {
      const elapsedSec = firstSec + pointerFraction(event) * (lastSec - firstSec);
      return visibleBars?.find((bar) => elapsedSec >= bar.startSec && elapsedSec <= bar.endSec) ?? null;
    }
    const distanceM = distanceAtPointer(event);
    return visibleBars?.find((bar) => distanceM >= bar.startDistanceM && distanceM <= bar.endDistanceM) ?? null;
  }

  function handlePointerDown(event: PointerEvent<SVGRectElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { distanceM: distanceAtPointer(event), clientX: event.clientX };
  }

  function handlePointerMove(event: PointerEvent<SVGRectElement>) {
    const distanceM = distanceAtPointer(event);
    if (bars) onHoverSegment(barAtPointer(event)?.id ?? null);
    else {
      if (clockLegs) setPointerSec(firstSec + pointerFraction(event) * (lastSec - firstSec));
      onHoverDistance(distanceM);
    }
    const start = dragStart.current;
    if (start && Math.abs(event.clientX - start.clientX) >= MIN_DRAG_PX) {
      setDraftSelection(orderedRange(start.distanceM, distanceM));
    }
  }

  function handlePointerUp() {
    if (draftSelection) onSelectionChange(draftSelection);
    dragStart.current = null;
    setDraftSelection(null);
  }

  /** Double-click inside the selection zooms to it; anywhere else zooms back out. */
  function handleDoubleClick(event: MouseEvent<SVGRectElement>) {
    const distanceM = distanceAtPointer(event);
    const isInsideSelection =
      selection != null && distanceM >= selection.startDistanceM && distanceM <= selection.endDistanceM;
    onZoomChange(isInsideSelection ? selection : null);
  }

  function handleKeyDown(event: KeyboardEvent<SVGSVGElement>) {
    // A bar's selection edges are its own ends, so [ and ] select whole rows.
    const startCursorM = hoveredBar?.startDistanceM ?? hoveredSample?.distanceM;
    const endCursorM = hoveredBar?.endDistanceM ?? hoveredSample?.distanceM;
    // Escape is handled page-wide so it can close dialogs before clearing the selection.
    if (event.key === "[" && startCursorM != null) {
      onSelectionChange(orderedRange(startCursorM, selection?.endDistanceM ?? lastM));
    } else if (event.key === "]" && endCursorM != null) {
      onSelectionChange(orderedRange(selection?.startDistanceM ?? firstM, endCursorM));
    } else if (visibleBars) {
      const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (direction === 0) return;
      const index = hoveredBar ? visibleBars.indexOf(hoveredBar) + direction : 0;
      onHoverSegment(visibleBars[Math.min(visibleBars.length - 1, Math.max(0, index))].id);
    } else {
      const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      // Shift jumps a whole km or mile, or half a minute on a clock axis.
      const samplesPerJump = clockLegs
        ? Math.round(SHIFT_JUMP_SEC / (samples[1].elapsedSec - samples[0].elapsedSec))
        : Math.round(METRES_PER_UNIT[units] / sampleSpacingM(samples));
      const step = direction * (event.shiftKey ? samplesPerJump : 1);
      if (step === 0) return;
      const nextIndex = Math.min(samples.length - 1, Math.max(0, (hoveredIndex < 0 ? 0 : hoveredIndex) + step));
      if (clockLegs) setPointerSec(samples[nextIndex].elapsedSec);
      onHoverDistance(samples[nextIndex].distanceM);
    }
    event.preventDefault();
  }

  const shadedSelection = draftSelection ?? selection;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {comparison && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          <LegendKey colorVar="--chart-series" label={`${comparison.referenceLabel} · ${raceName}`} />
          <LegendKey colorVar="--chart-series-2" label={`${comparison.label} · ${comparison.name}`} />
          <span className="text-zinc-500">
            {comparison.note ?? alignmentNote(comparison.alignment)}
          </span>
        </div>
      )}
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <svg
          width={width}
          height={height}
          tabIndex={0}
          role="img"
          aria-label="Pace, heart rate, power and running form over distance, over a grey elevation profile. Arrow keys move along the course (Shift for a whole km or mile); [ and ] set a selection at the cursor; Escape clears it. Pinch or Ctrl and scroll to zoom; scroll sideways to pan when zoomed."
          onKeyDown={handleKeyDown}
          onBlur={() => (bars ? onHoverSegment(null) : onHoverDistance(null))}
          className="block outline-none"
        >
          {panels.map((panel, panelIndex) => {
            const top = panelTop(panelIndex);
            const panelBars = panel.barValue && visibleBars ? visibleBars : null;
            const overlaySamples = panel.comparable && comparisonSamples && !panelBars ? comparisonSamples : [];
            const barValues = panelBars?.flatMap((bar) => [panel.barValue!(bar), panel.key === "pace" ? comparisonPace(bar) : undefined]);
            const values = (barValues ?? [...samples, ...overlaySamples].map(panel.value)).filter((v): v is number => v != null);
            const [min, max] = panelBars ? withBarFloor(panel.extent(values), panel.inverted) : panel.extent(values);
            const y = (value: number) => {
              const fraction = (value - min) / (max - min);
              return top + (panel.inverted ? fraction : 1 - fraction) * panelHeight;
            };
            const linePath = pathFor(samples, panel.value, sampleX, y);
            const overlayPath = overlaySamples.length > 0 ? pathFor(overlaySamples, panel.value, sampleX, y) : null;
            const clipId = `${clipIdPrefix}-${panelIndex}`;
            const elevationY = (altitudeM: number) =>
              top + (1 - (altitudeM - elevationMin) / (elevationMax - elevationMin)) * panelHeight;

            return (
              <g key={panel.title}>
                <clipPath id={clipId}>
                  <rect x={MARGIN.left} y={top} width={plotWidth} height={panelHeight} />
                </clipPath>
                <text x={MARGIN.left} y={top - 8} className="fill-[var(--chart-text)] text-xs font-medium">
                  {panel.title}
                </text>
                {showsElevation && (
                  <>
                    <path
                      d={`${pathFor(samples, (s) => s.altitudeM, sampleX, elevationY)} L${MARGIN.left + plotWidth},${top + panelHeight} L${MARGIN.left},${top + panelHeight} Z`}
                      clipPath={`url(#${clipId})`}
                      style={{ fill: "var(--chart-elevation)" }}
                    />
                    <text x={MARGIN.left + plotWidth + ELEVATION_AXIS_WIDTH} y={top - 8} textAnchor="end" className="fill-[var(--chart-text)] text-[11px]">
                      m
                    </text>
                    {niceTicks(elevationMin, elevationMax, 3).map((tick) => (
                      <text
                        key={tick}
                        x={MARGIN.left + plotWidth + 6}
                        y={elevationY(tick)}
                        dy="0.32em"
                        className="fill-[var(--chart-text)] text-[11px] tabular-nums"
                      >
                        {tick}
                      </text>
                    ))}
                  </>
                )}
                {clockLegs && !panelBars && (
                  <g clipPath={`url(#${clipId})`}>
                    {clockLegs.filter(isBeer).map((beer) => {
                      const [startX, endX] = spanX(beer);
                      return (
                        <BeerBand
                          key={beer.id}
                          bar={beer}
                          left={startX}
                          width={endX - startX}
                          top={top}
                          bottom={top + panelHeight}
                          isHighlighted={beer.id === highlightedSegment?.id}
                          showsLabel={panel.key === "pace"}
                        />
                      );
                    })}
                  </g>
                )}
                {comparison?.sharedRange && (
                  <rect
                    x={rangeX(comparison.sharedRange)[0]}
                    y={top}
                    width={Math.max(0, rangeX(comparison.sharedRange)[1] - rangeX(comparison.sharedRange)[0])}
                    height={panelHeight}
                    clipPath={`url(#${clipId})`}
                    style={{ fill: "var(--chart-series-2)" }}
                    opacity={0.07}
                  >
                    <title>The stretch of route both races ran</title>
                  </rect>
                )}
                {panel.ticks(min, max).map((tick) => (
                  <g key={tick}>
                    <line x1={MARGIN.left} x2={MARGIN.left + plotWidth} y1={y(tick)} y2={y(tick)} style={{ stroke: "var(--chart-grid)" }} />
                    <text x={MARGIN.left - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-[var(--chart-text)] text-[11px] tabular-nums">
                      {/* Ticks fall on round values, so the unit and a trailing ".0" are clutter. */}
                      {panel.format(tick).replace(/ \w+$/, "").replace(/\.0$/, "")}
                    </text>
                  </g>
                ))}
                {shadedSelection && (
                  <rect
                    x={rangeX(shadedSelection)[0]}
                    y={top}
                    width={Math.max(0, rangeX(shadedSelection)[1] - rangeX(shadedSelection)[0])}
                    height={panelHeight}
                    clipPath={`url(#${clipId})`}
                    style={{ fill: "var(--chart-series)" }}
                    opacity={0.12}
                  />
                )}
                {highlightedSegment && highlightedSegment.id !== "selection" && (
                  <rect
                    x={spanX(highlightedSegment)[0]}
                    y={top}
                    width={spanX(highlightedSegment)[1] - spanX(highlightedSegment)[0]}
                    height={panelHeight}
                    clipPath={`url(#${clipId})`}
                    style={{ fill: "var(--chart-text)" }}
                    opacity={0.12}
                  />
                )}
                <g clipPath={`url(#${clipId})`}>
                  {panel.key === "delta" && (
                    <line x1={MARGIN.left} x2={MARGIN.left + plotWidth} y1={y(0)} y2={y(0)} style={{ stroke: "var(--chart-text)" }} />
                  )}
                  {panelBars ? (
                    <Bars
                      bars={panelBars}
                      value={panel.barValue!}
                      markerValue={panel.key === "pace" ? comparisonPace : undefined}
                      spanX={spanX}
                      y={y}
                      top={top}
                      bottom={top + panelHeight}
                      highlightedId={hoveredBar?.id}
                    />
                  ) : (
                    <>
                      {overlayPath && (
                        <path d={overlayPath} fill="none" style={{ stroke: "var(--chart-series-2)" }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                      )}
                      <path d={linePath} fill="none" style={{ stroke: "var(--chart-series)" }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                    </>
                  )}
                </g>
                {!panelBars && hoveredSample && panel.value(hoveredSample) != null && (
                  <circle
                    cx={sampleX(hoveredSample)}
                    cy={Math.min(top + panelHeight, Math.max(top, y(panel.value(hoveredSample)!)))}
                    r={4}
                    style={{ fill: "var(--chart-series)", stroke: "var(--chart-surface)" }}
                    strokeWidth={2}
                  />
                )}
              </g>
            );
          })}

          {(clockLegs
            ? durationTicks(firstSec, lastSec, Math.max(2, Math.floor(plotWidth / 80))).map((tick) => ({ tick, tickX: xAtSec(tick), label: formatDuration(tick) }))
            : niceTicks(firstM / METRES_PER_UNIT[units], lastM / METRES_PER_UNIT[units], Math.max(2, Math.floor(plotWidth / 80))).map((tick) => ({
                tick,
                tickX: x(tick * METRES_PER_UNIT[units]),
                label: `${tick} ${units}`,
              }))
          ).map(({ tick, tickX, label }) => (
            <text key={tick} x={tickX} y={height - 8} textAnchor="middle" className="fill-[var(--chart-text)] text-[11px] tabular-nums">
              {label}
            </text>
          ))}

          {!bars && hoveredSample && (
            <line
              x1={sampleX(hoveredSample)}
              x2={sampleX(hoveredSample)}
              y1={MARGIN.top}
              y2={height - MARGIN.bottom}
              style={{ stroke: "var(--chart-text)" }}
              strokeWidth={1}
            />
          )}

          <rect
            x={MARGIN.left}
            y={MARGIN.top}
            width={plotWidth}
            height={height - MARGIN.top - MARGIN.bottom}
            ref={plotRef}
            fill="transparent"
            className="cursor-crosshair"
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => {
              setPointerSec(null);
              if (bars) onHoverSegment(null);
              else onHoverDistance(null);
            }}
            onDoubleClick={handleDoubleClick}
          />
        </svg>

        {hoveredBar && (
          <BarTooltip
            bar={hoveredBar}
            panels={panels}
            comparisonPace={comparison ? comparisonPace(hoveredBar) : undefined}
            comparisonLabel={comparison?.label}
            left={(spanX(hoveredBar)[0] + spanX(hoveredBar)[1]) / 2}
            containerWidth={width}
          />
        )}
        {!bars && hoveredSample && (
          <ChartTooltip
            sample={hoveredSample}
            comparisonSample={hoveredComparisonSample}
            panels={panels}
            showsElevation={showsElevation}
            beerLabel={clockLegs?.find((leg) => isBeer(leg) && hoveredSample.elapsedSec >= leg.startSec && hoveredSample.elapsedSec <= leg.endSec)?.label}
            units={units}
            left={sampleX(hoveredSample)}
            containerWidth={width}
          />
        )}
      </div>
    </div>
  );
}

/** `isArea`: the key is a filled block, matching the elevation backdrop rather than a line. */
function TooltipRow({ colorVar, value, label, isArea }: { colorVar: string; value: string; label: string; isArea?: boolean }) {
  return (
    <p className="flex items-center gap-2 tabular-nums">
      <span className={`inline-block w-3 ${isArea ? "h-2 rounded-sm" : "h-0.5"}`} style={{ background: `var(${colorVar})` }} />
      <span className="font-semibold">{value}</span>
      <span className="text-zinc-500">{label}</span>
    </p>
  );
}

function LegendKey({ colorVar, label }: { colorVar: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="inline-block h-0.5 w-4" style={{ background: `var(${colorVar})` }} />
      {label}
    </span>
  );
}

function ChartTooltip({
  sample,
  comparisonSample,
  panels,
  showsElevation,
  beerLabel,
  units,
  left,
  containerWidth,
}: {
  sample: ChartSample;
  comparisonSample: ChartSample | null;
  panels: Panel[];
  showsElevation: boolean;
  /** Names the beer being drunk at this moment, since its pace row is blank. */
  beerLabel: string | undefined;
  units: Units;
  left: number;
  containerWidth: number;
}) {
  const flipToLeft = left > containerWidth - 180;
  return (
    <div
      className="pointer-events-none absolute top-2 rounded-md border border-zinc-200 bg-white/95 px-3 py-2 text-xs shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95"
      style={flipToLeft ? { right: containerWidth - left + 10 } : { left: left + 10 }}
    >
      <p className="mb-1 tabular-nums text-zinc-500">
        {beerLabel && `${beerLabel} · `}
        {formatDistance(sample.distanceM, units)} {units} · {formatDuration(sample.elapsedSec)}
      </p>
      {panels.map((panel) => {
        const value = panel.value(sample);
        const comparisonValue = panel.comparable && comparisonSample ? panel.value(comparisonSample) : undefined;
        const label = panel.title.replace(/ \S+$/, "");
        return (
          <Fragment key={panel.title}>
            {value != null && <TooltipRow colorVar="--chart-series" value={panel.format(value)} label={label} />}
            {comparisonValue != null && (
              <TooltipRow colorVar="--chart-series-2" value={panel.format(comparisonValue)} label={label} />
            )}
          </Fragment>
        );
      })}
      {showsElevation && sample.altitudeM != null && (
        <TooltipRow colorVar="--chart-elevation" value={formatElevation(sample.altitudeM)} label="Elevation" isArea />
      )}
    </div>
  );
}

/** One bar per row, from the bottom of the panel, with the comparison's value marked across it. */
function Bars({
  bars,
  value,
  markerValue,
  spanX,
  y,
  top: panelTop,
  bottom,
  highlightedId,
}: {
  bars: Segment[];
  value: (segment: Segment) => number | undefined;
  markerValue?: (segment: Segment) => number | undefined;
  spanX: (span: Span) => [number, number];
  y: (value: number) => number;
  top: number;
  bottom: number;
  highlightedId: string | undefined;
}) {
  return bars.map((bar) => {
    const barValue = value(bar);
    const [startX, endX] = spanX(bar);
    const left = startX + BAR_GAP_PX / 2;
    const width = Math.max(1, endX - startX - BAR_GAP_PX);
    if (barValue == null) {
      return isBeer(bar) ? (
        <BeerBand key={bar.id} bar={bar} left={left} width={width} top={panelTop} bottom={bottom} isHighlighted={bar.id === highlightedId} />
      ) : null;
    }
    const top = Math.min(bottom, y(barValue));
    const marker = markerValue?.(bar);
    return (
      <g key={bar.id}>
        <rect
          x={left}
          y={top}
          width={width}
          height={bottom - top}
          style={{ fill: isBeer(bar) ? "var(--chart-beer)" : "var(--chart-series)" }}
          opacity={bar.id === highlightedId ? 1 : 0.7}
        />
        {marker != null && (
          <line x1={left} x2={left + width} y1={y(marker)} y2={y(marker)} style={{ stroke: "var(--chart-series-2)" }} strokeWidth={2.5} />
        )}
      </g>
    );
  });
}

/** Fills the panel's height, since a beer has no value to plot here, and carries the beer's time when it fits. */
function BeerBand({
  bar,
  left,
  width,
  top,
  bottom,
  isHighlighted,
  showsLabel = true,
}: {
  bar: Segment;
  left: number;
  width: number;
  top: number;
  bottom: number;
  isHighlighted: boolean;
  showsLabel?: boolean;
}) {
  const label = formatDuration(bar.durationSec);
  return (
    <g>
      <rect x={left} y={top} width={width} height={bottom - top} style={{ fill: "var(--chart-beer)" }} opacity={isHighlighted ? 0.6 : 0.35} />
      {showsLabel && width >= BEER_LABEL_MIN_WIDTH_PX && (
        <text x={left + width / 2} y={(top + bottom) / 2} dy="0.32em" textAnchor="middle" className="fill-[var(--chart-text)] text-[11px] tabular-nums">
          {label}
        </text>
      )}
    </g>
  );
}

function BarTooltip({
  bar,
  panels,
  comparisonPace,
  comparisonLabel,
  left,
  containerWidth,
}: {
  bar: Segment;
  panels: Panel[];
  comparisonPace: number | undefined;
  comparisonLabel: string | undefined;
  left: number;
  containerWidth: number;
}) {
  const flipToLeft = left > containerWidth - 180;
  return (
    <div
      className="pointer-events-none absolute top-2 rounded-md border border-zinc-200 bg-white/95 px-3 py-2 text-xs shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95"
      style={flipToLeft ? { right: containerWidth - left + 10 } : { left: left + 10 }}
    >
      <p className="mb-1 tabular-nums text-zinc-500">
        {bar.label} · {formatDuration(bar.durationSec)}
      </p>
      {panels.map((panel) => {
        const value = panel.barValue?.(bar);
        const label = panel.title.replace(/ \S+$/, "");
        return (
          <Fragment key={panel.title}>
            {value != null && <TooltipRow colorVar="--chart-series" value={panel.format(value)} label={label} />}
            {panel.key === "pace" && comparisonPace != null && (
              <TooltipRow colorVar="--chart-series-2" value={panel.format(comparisonPace)} label={`${comparisonLabel} pace`} />
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function pathFor(
  samples: ChartSample[],
  value: (sample: ChartSample) => number | undefined,
  x: (sample: ChartSample) => number,
  y: (value: number) => number,
): string {
  let path = "";
  let penDown = false;
  for (const sample of samples) {
    const v = value(sample);
    if (v == null) {
      penDown = false;
      continue;
    }
    path += `${penDown ? "L" : "M"}${x(sample).toFixed(1)},${y(v).toFixed(1)}`;
    penDown = true;
  }
  return path;
}

/** Samples inside the range plus one either side, so lines run to the chart edges. */
function samplesInRange(samples: ChartSample[], range: DistanceRange): ChartSample[] {
  const firstInside = samples.findIndex((sample) => sample.distanceM >= range.startDistanceM);
  const lastInside = samples.findLastIndex((sample) => sample.distanceM <= range.endDistanceM);
  return samples.slice(Math.max(0, firstInside - 1), lastInside + 2);
}

/** The stretch of race clock a time axis shows: the whole race, or the zoomed distances read off the bars. */
function clockRange(bars: Segment[], zoomRange: DistanceRange | null): [number, number] {
  const wholeRace: [number, number] = [bars[0].startSec, bars[bars.length - 1].endSec];
  if (!zoomRange) return wholeRace;
  const zoomed: [number, number] = [
    timeAtBarDistance(bars, zoomRange.startDistanceM, "start"),
    timeAtBarDistance(bars, zoomRange.endDistanceM, "end"),
  ];
  return zoomed[1] > zoomed[0] ? zoomed : wholeRace;
}

function orderedRange(aM: number, bM: number): DistanceRange {
  return { startDistanceM: Math.min(aM, bM), endDistanceM: Math.max(aM, bM) };
}

function sampleSpacingM(samples: ChartSample[]): number {
  return samples.length > 1 ? samples[1].distanceM - samples[0].distanceM : 1;
}

function nearestSampleAtSec(samples: ChartSample[], elapsedSec: number): ChartSample {
  const stepSec = samples.length > 1 ? samples[1].elapsedSec - samples[0].elapsedSec : 1;
  const index = Math.round((elapsedSec - samples[0].elapsedSec) / stepSec);
  return samples[Math.min(samples.length - 1, Math.max(0, index))];
}

function nearestSample(samples: ChartSample[], distanceM: number): ChartSample {
  const index = Math.round((distanceM - samples[0].distanceM) / sampleSpacingM(samples));
  return samples[Math.min(samples.length - 1, Math.max(0, index))];
}

/** Bars grow from the bottom of the panel, so the lowest needs room below it or it reads as zero. */
function withBarFloor([min, max]: [number, number], isInverted = false): [number, number] {
  const room = (max - min) * BAR_FLOOR_SHARE;
  return isInverted ? [min, max + room] : [min - room, max];
}

function pad([min, max]: [number, number], fraction: number, minimumSpan = 1): [number, number] {
  const span = Math.max(max - min, minimumSpan);
  const middle = (min + max) / 2;
  return [middle - (span / 2) * (1 + fraction), middle + (span / 2) * (1 + fraction)];
}

/**
 * Glides the lines between data sets on the same distance grid, such as when smoothing
 * is toggled, instead of jumping. Data with a different number of points switches instantly.
 */
function useTweenedSamples(target: ChartSample[], durationMs: number): ChartSample[] {
  const [displayed, setDisplayed] = useState(target);
  const displayedRef = useRef(target);

  useEffect(() => {
    const from = displayedRef.current;
    if (from === target) return;
    const canTween = from.length === target.length && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startMs = performance.now();
    let frame = 0;

    const tick = (nowMs: number) => {
      const progress = canTween ? Math.min(1, (nowMs - startMs) / durationMs) : 1;
      const next = progress === 1 ? target : blendSamples(from, target, easeInOutCubic(progress));
      displayedRef.current = next;
      setDisplayed(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  // A new file has a different grid; never draw the previous race's lines against it.
  return displayed.length === target.length ? displayed : target;
}

function easeInOutCubic(progress: number): number {
  return progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
}

/**
 * The element's content size, kept current as the pane is resized. A callback ref, so the observer
 * moves to the new element when the chart swaps its placeholder for the real thing.
 */
function useElementSize<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, element, ...size };
}

/** Pixels of pinch or Ctrl-scroll per doubling of the visible stretch, roughly; matches the map's pinch feel. */
const WHEEL_ZOOM_RATE = 0.01;

/**
 * Pinch (or Ctrl and scroll) zooms the chart around the pointer; scrolling sideways, or Shift and scroll,
 * pans a zoomed chart. Plain vertical scrolling is left to the page. A native listener, because React's
 * wheel events are passive and can't stop the browser zooming the whole page on a pinch.
 */
function useWheelZoom(
  element: HTMLElement | null,
  plotRef: { current: SVGRectElement | null },
  latest: { current: { allSamples: ChartSample[]; zoomRange: DistanceRange | null; onZoomChange: (range: DistanceRange | null) => void } },
) {
  useEffect(() => {
    if (!element) return;
    function handleWheel(event: WheelEvent) {
      const { allSamples, zoomRange, onZoomChange } = latest.current;
      const plot = plotRef.current?.getBoundingClientRect();
      if (!plot || plot.width === 0 || allSamples.length < 2) return;
      const full = { startDistanceM: allSamples[0].distanceM, endDistanceM: allSamples[allSamples.length - 1].distanceM };
      const view = zoomRange ?? full;
      const spanM = view.endDistanceM - view.startDistanceM;

      if (event.ctrlKey) {
        event.preventDefault();
        const fraction = Math.min(1, Math.max(0, (event.clientX - plot.left) / plot.width));
        onZoomChange(zoomedRange(zoomRange, full, Math.exp(event.deltaY * WHEEL_ZOOM_RATE), view.startDistanceM + fraction * spanM));
        return;
      }
      const sidewaysPx = event.deltaX !== 0 ? event.deltaX : event.shiftKey ? event.deltaY : 0;
      if (zoomRange && sidewaysPx !== 0) {
        event.preventDefault();
        onZoomChange(pannedRange(zoomRange, full, (sidewaysPx / plot.width) * spanM));
      }
    }
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [element, plotRef, latest]);
}
