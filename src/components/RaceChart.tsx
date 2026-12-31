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
import { axisView, gridStep, nearestOnGrid, type ChartAxis, type RacePoint } from "@/lib/chart/chartAxis";
import { blendSamples, type ChartSample } from "@/lib/chart/chartSamples";
import { classMerge } from "@/lib/classMerge";
import { alignmentNote, comparisonTimeForSpan } from "@/lib/compare/comparison";
import type { EntrantComparison } from "@/lib/compare/entrant";
import { REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { comparisonDistanceDuring, sameTimeNote, type SameTime } from "@/lib/compare/sameTime";
import { niceTicks, durationTicks, robustExtent } from "@/lib/chart/scale";
import { pannedRange, zoomedRange } from "@/lib/chart/zoom";
import { formatDuration } from "@/lib/format";
import { formatDistance, formatPace, paceInUnits, type PaceUnit, type Units } from "@/lib/units";

type Props = {
  /** What the chart is laid out along; `samples` must be evenly spaced on it. */
  axis: ChartAxis;
  samples: ChartSample[];
  units: Units;
  paceUnit: PaceUnit;
  highlightedSegment: Segment | null;
  selection: DistanceRange | null;
  onSelectionChange: (selection: DistanceRange | null) => void;
  zoomRange: DistanceRange | null;
  onZoomChange: (zoomRange: DistanceRange | null) => void;
  hiddenPanels: PanelKey[];
  /** Every race compared with this one, each a line in the gap panel. */
  comparisons: EntrantComparison[];
  /** The one drawn against this race in the other panels; its samples are already on this race's distance axis. */
  comparison: EntrantComparison | null;
  /** Set to compare races at the same race time instead of the same place: each comparison read at the times of `samples`, by its id. */
  sameTimes: Map<string, SameTime> | null;
  raceName: string;
  cursor: RacePoint | null;
  /** The cursor is a replay's rather than the pointer's, so no tooltip follows it over the chart. */
  isCursorReplay: boolean;
  onCursorChange: (cursor: RacePoint | null) => void;
  /** A click that isn't a drag, for moving a replay to that moment. */
  onPickMoment?: (moment: RacePoint) => void;
  /** Rows to draw as one bar each instead of lines, such as laps; null draws lines. */
  bars: Segment[] | null;
  onHoverSegment: (segmentId: string | null) => void;
  /** A beer mile's beers, shaded behind the lines; empty for any other race. */
  beers: Segment[];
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

type PanelLine = { colorVar: string; label: string; value: (sample: ChartSample) => number | undefined };

/** This race's line, named after its panel in the tooltip without the unit. */
const ownLine = (title: string, value: PanelLine["value"]): PanelLine[] => [{ colorVar: REFERENCE_COLOR_VAR, label: title.replace(/ \S+$/, ""), value }];

type Panel = {
  key: PanelKey | "delta";
  title: string;
  /** The panel's own line, or a line for each compared race. */
  lines: PanelLine[];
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
    lines: ownLine(`Pace /${paceUnit}`, (s) => (s.paceSecPerKm == null ? undefined : paceInUnits(s.paceSecPerKm, paceUnit))),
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
    lines: ownLine("Heart rate bpm", (s) => s.heartRateBpm),
    barValue: (segment) => segment.avgHeartRateBpm,
    format: (v) => `${Math.round(v)} bpm`,
    comparable: true,
    extent: (values) => pad(robustExtent(values, 0.005), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
  {
    key: "power",
    title: "Power W",
    lines: ownLine("Power W", (s) => s.powerW),
    barValue: (segment) => (isBeer(segment) ? undefined : segment.avgPowerW),
    format: (v) => `${Math.round(v)} W`,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
  {
    key: "form",
    title: "Step length m",
    lines: ownLine("Step length m", (s) => s.stepLengthM),
    barValue: (segment) => (isBeer(segment) ? undefined : segment.avgStepLengthM),
    format: (v) => `${v.toFixed(2)} m`,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
  {
    key: "form",
    title: "Ground contact ms",
    lines: ownLine("Ground contact ms", (s) => s.groundContactMs),
    barValue: (segment) => (isBeer(segment) ? undefined : segment.avgGroundContactMs),
    format: (v) => `${Math.round(v)} ms`,
    extent: (values) => pad(robustExtent(values, 0.01), 0.08),
    ticks: (min, max) => niceTicks(min, max, 3),
  },
];

/** The gap to each compared race; above zero this race was ahead. A single one is drawn in this race's colour, as its lead. */
function gapLines(comparisons: EntrantComparison[], valueFor: (comparison: EntrantComparison) => PanelLine["value"]): PanelLine[] {
  if (comparisons.length !== 1) {
    return comparisons.map((comparison) => ({ colorVar: comparison.colorVar, label: `ahead of ${comparison.label}`, value: valueFor(comparison) }));
  }
  const [comparison] = comparisons;
  return [{ colorVar: REFERENCE_COLOR_VAR, label: `${comparison.referenceLabel} ahead of ${comparison.label}`, value: valueFor(comparison) }];
}

const gapTitle = (comparisons: EntrantComparison[], unit: string) =>
  `${comparisons[0].referenceLabel} ahead of ${comparisons.length === 1 ? comparisons[0].label : "each race"} (${unit})`;

/** Seconds ahead of each compared race on reaching the same place. */
function deltaPanel(comparisons: EntrantComparison[]): Panel {
  return {
    key: "delta",
    title: gapTitle(comparisons, "s"),
    lines: gapLines(comparisons, ({ delta }) => {
      const aheadSecByPosition = new Map(delta.map((point) => [Math.round(point.positionM), point.deltaSec]));
      return (sample) => aheadSecByPosition.get(Math.round(sample.distanceM));
    }),
    format: (v) => `${v >= 0 ? "+" : "−"}${formatDuration(Math.abs(v))}`,
    extent: (values) => pad([Math.min(0, ...values), Math.max(0, ...values)], 0.1, 10),
    ticks: (min, max) => niceTicks(min, max, 3),
  };
}

/** Metres ahead of each compared race at the same race time. */
function distanceAheadPanel(comparisons: EntrantComparison[], sameTimes: Map<string, SameTime>): Panel {
  return {
    key: "delta",
    title: gapTitle(comparisons, "m"),
    lines: gapLines(comparisons, ({ id }) => {
      const aheadMByTime = new Map(sameTimes.get(id)?.gaps.map((gap) => [gap.elapsedSec, gap.aheadM]));
      return (sample) => aheadMByTime.get(sample.elapsedSec);
    }),
    format: (v) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))} m`,
    extent: (values) => pad([Math.min(0, ...values), Math.max(0, ...values)], 0.1, 50),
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
/** Narrower beer bands drop their time label rather than spill onto the laps beside them. */
const BEER_LABEL_MIN_WIDTH_PX = 28;
/** How far below the lowest bar the panel extends, as a share of the bars' own range. */
const BAR_FLOOR_SHARE = 0.4;
/** Below this, a press-and-release is a click on the chart, not a drag. */
const MIN_DRAG_PX = 4;

export function RaceChart({
  axis,
  samples: targetSamples,
  units,
  paceUnit,
  highlightedSegment,
  selection,
  onSelectionChange,
  zoomRange,
  onZoomChange,
  hiddenPanels,
  comparisons,
  comparison,
  sameTimes,
  raceName,
  cursor,
  isCursorReplay,
  onCursorChange,
  onPickMoment,
  bars,
  onHoverSegment,
  beers,
}: Props) {
  const allSamples = useTweenedSamples(targetSamples, TRANSITION_MS);
  const [firstValue, lastValue] = axisView(axis, zoomRange);
  const inView = (candidates: ChartSample[]) => (zoomRange ? samplesInView(candidates, axis, firstValue, lastValue) : candidates);
  const samples = inView(allSamples);
  /** Up to this race's finish. By race clock the rest of the chart belongs to whoever finished later. */
  const raceSamples = samples.filter((sample) => axis.valueOf(sample) <= axis.finish);
  const dragStart = useRef<{ distanceM: number; clientX: number } | null>(null);
  const [draftSelection, setDraftSelection] = useState<DistanceRange | null>(null);
  const { ref: containerRef, element: containerElement, width, height: paneHeight } = useElementSize<HTMLDivElement>();
  const plotRef = useRef<SVGRectElement>(null);
  const latestZoom = useRef({ allSamples, zoomRange, onZoomChange });
  useEffect(() => {
    latestZoom.current = { allSamples, zoomRange, onZoomChange };
  });
  useWheelZoom(containerElement, plotRef, latestZoom);
  const clipIdPrefix = useId();

  const sameTime = (comparison && sameTimes?.get(comparison.id)) ?? null;
  const comparisonSamples = comparison && inView(sameTime?.samples ?? comparison.samples);
  const gapPanel = comparisons.length > 0 ? (sameTimes ? distanceAheadPanel(comparisons, sameTimes) : deltaPanel(comparisons)) : null;
  const panels = [...(gapPanel ? [gapPanel] : []), ...panelsFor(paceUnit)].filter(
    (panel) =>
      !(panel.key !== "delta" && hiddenPanels.includes(panel.key)) &&
      // Pace is always measured, though a beer mile leaves it blank through the beers.
      // The gap over a shared stretch is the point of comparing it, however little of this race the stretch covers.
      (panel.key === "pace" ||
        (panel.key === "delta" && comparisons.some(({ sharedRange }) => sharedRange != null)) ||
        panel.lines.some(({ value }) => raceSamples.filter((sample) => value(sample) != null).length >= raceSamples.length / 2)),
  );
  if (width === 0 || panels.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div ref={containerRef} className="min-h-0 flex-1" />
      </div>
    );
  }

  const altitudesM = samples.map((sample) => sample.altitudeM).filter((altitudeM): altitudeM is number => altitudeM != null);
  const showsElevation = !hiddenPanels.includes("elevation") && altitudesM.length >= raceSamples.length / 2;
  const [elevationMin, elevationMax] = showsElevation ? elevationDomain(altitudesM) : [0, 1];
  const plotWidth = width - MARGIN.left - MARGIN.right - (showsElevation ? ELEVATION_AXIS_WIDTH : 0);
  const fittedPanelHeight = (paneHeight - MARGIN.top - MARGIN.bottom - (panels.length - 1) * PANEL_GAP) / panels.length;
  const panelHeight = Math.floor(Math.min(MAX_PANEL_HEIGHT, Math.max(MIN_PANEL_HEIGHT, fittedPanelHeight)));
  const height = MARGIN.top + panels.length * (panelHeight + PANEL_GAP) - PANEL_GAP + MARGIN.bottom;
  const firstM = zoomRange?.startDistanceM ?? samples[0].distanceM;
  const lastM = zoomRange?.endDistanceM ?? samples[samples.length - 1].distanceM;
  const x = (value: number) => MARGIN.left + ((value - firstValue) / (lastValue - firstValue)) * plotWidth;
  const sampleX = (sample: ChartSample) => x(axis.valueOf(sample));
  const toPixels = ([from, to]: [number, number]): [number, number] => [x(from), x(to)];
  const spanX = (span: Span) => toPixels(axis.spanOf(span));
  const rangeX = (range: DistanceRange) => toPixels(axis.rangeOf(range));
  const panelTop = (index: number) => MARGIN.top + index * (panelHeight + PANEL_GAP);

  const hoveredSample = cursor && nearestOnGrid(samples, axis.valueOf(cursor), axis.valueOf);
  const hoveredComparisonSample = hoveredSample && comparisonSamples?.length ? comparisonSampleAt(comparisonSamples, hoveredSample) : null;
  const hoveredIndex = hoveredSample ? samples.indexOf(hoveredSample) : -1;
  const visibleBars =
    bars?.filter((bar) => {
      const [start, end] = axis.spanOf(bar);
      return end > firstValue && start < lastValue;
    }) ?? null;
  // In bar mode the hovered row stands in for a cursor, from the chart or from the table.
  const hoveredBar = visibleBars?.find((bar) => bar.id === highlightedSegment?.id) ?? null;
  /** The comparison's pace over the bar's stretch, or over the same minutes at the same time, marked on each pace bar. */
  const comparisonPace = (bar: Segment): number | undefined => {
    if (bar.endDistanceM <= bar.startDistanceM) return undefined;
    if (comparison && sameTime) {
      const coveredM = comparisonDistanceDuring(comparison, bar.startSec, bar.endSec);
      return coveredM ? paceInUnits(bar.durationSec / (coveredM / 1000), paceUnit) : undefined;
    }
    const otherSec = comparison && comparisonTimeForSpan(comparison, bar.startDistanceM, bar.endDistanceM);
    return otherSec == null ? undefined : paceInUnits(otherSec / ((bar.endDistanceM - bar.startDistanceM) / 1000), paceUnit);
  };

  /** The other race's sample at the hovered time or place; at the same time there's none once it has finished. */
  function comparisonSampleAt(candidates: ChartSample[], hovered: ChartSample): ChartSample | null {
    if (sameTime) return candidates.find((sample) => sample.elapsedSec === hovered.elapsedSec) ?? null;
    return nearestOnGrid(candidates, hovered.distanceM, (sample) => sample.distanceM);
  }

  function pointAtPointer(event: MouseEvent<SVGRectElement>): RacePoint {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    return axis.pointAt(firstValue + fraction * (lastValue - firstValue));
  }

  function barAt(point: RacePoint): Segment | null {
    const value = axis.valueOf(point);
    return (
      visibleBars?.find((bar) => {
        const [start, end] = axis.spanOf(bar);
        return value >= start && value <= end;
      }) ?? null
    );
  }

  function handlePointerDown(event: PointerEvent<SVGRectElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { distanceM: pointAtPointer(event).distanceM, clientX: event.clientX };
  }

  function handlePointerMove(event: PointerEvent<SVGRectElement>) {
    const point = pointAtPointer(event);
    if (bars) onHoverSegment(barAt(point)?.id ?? null);
    else onCursorChange(point);
    const start = dragStart.current;
    if (start && Math.abs(event.clientX - start.clientX) >= MIN_DRAG_PX) {
      setDraftSelection(orderedRange(start.distanceM, point.distanceM));
    }
  }

  /** A stretch with no length, such as one dragged after this race finished, isn't a selection. */
  function select(range: DistanceRange) {
    if (range.endDistanceM > range.startDistanceM) onSelectionChange(range);
  }

  function handlePointerUp(event: PointerEvent<SVGRectElement>) {
    if (draftSelection) select(draftSelection);
    else if (dragStart.current) onPickMoment?.(pointAtPointer(event));
    dragStart.current = null;
    setDraftSelection(null);
  }

  /** Double-click inside the selection zooms to it; anywhere else zooms back out. */
  function handleDoubleClick(event: MouseEvent<SVGRectElement>) {
    const { distanceM } = pointAtPointer(event);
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
      select(orderedRange(startCursorM, selection?.endDistanceM ?? lastM));
    } else if (event.key === "]" && endCursorM != null) {
      select(orderedRange(selection?.startDistanceM ?? firstM, endCursorM));
    } else if (visibleBars) {
      const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (direction === 0) return;
      const index = hoveredBar ? visibleBars.indexOf(hoveredBar) + direction : 0;
      onHoverSegment(visibleBars[Math.min(visibleBars.length - 1, Math.max(0, index))].id);
    } else {
      const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      const samplesPerJump = Math.round(axis.jump(units) / gridStep(samples, axis.valueOf));
      const step = direction * (event.shiftKey ? samplesPerJump : 1);
      if (step === 0) return;
      const nextIndex = Math.min(samples.length - 1, Math.max(0, (hoveredIndex < 0 ? 0 : hoveredIndex) + step));
      onCursorChange(samples[nextIndex]);
    }
    event.preventDefault();
  }

  const shadedSelection = draftSelection ?? selection;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {comparison && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          {comparisons.length === 1 ? (
            <>
              <LegendKey colorVar={REFERENCE_COLOR_VAR} label={`${comparison.referenceLabel} · ${raceName}`} />
              <LegendKey colorVar={comparison.colorVar} label={`${comparison.label} · ${comparison.name}`} />
            </>
          ) : (
            <>
              <LegendKey colorVar={REFERENCE_COLOR_VAR} label={comparison.referenceLabel} />
              {comparisons.map(({ id, colorVar, label }) => (
                <LegendKey key={id} colorVar={colorVar} label={label} />
              ))}
            </>
          )}
          <span className="text-muted">
            {sameTime ? sameTimeNote(comparison) : (comparison.note ?? alignmentNote(comparison.alignment))}
          </span>
        </div>
      )}
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <svg
          width={width}
          height={height}
          tabIndex={0}
          role="img"
          aria-label="Pace, heart rate, power and running form through the race, over a grey elevation profile. Arrow keys move along it (Shift for a bigger step); [ and ] set a selection at the cursor; Escape clears it. Pinch or Ctrl and scroll to zoom; scroll sideways to pan when zoomed."
          onKeyDown={handleKeyDown}
          onBlur={() => (bars ? onHoverSegment(null) : onCursorChange(null))}
          className="block outline-none"
        >
          {panels.map((panel, panelIndex) => {
            const top = panelTop(panelIndex);
            const panelBars = panel.barValue && visibleBars ? visibleBars : null;
            const overlaySamples = panel.comparable && comparisonSamples && !panelBars ? comparisonSamples : [];
            const barValues = panelBars?.flatMap((bar) => [panel.barValue!(bar), panel.key === "pace" ? comparisonPace(bar) : undefined]);
            const [ownPanelLine] = panel.lines;
            const values = (barValues ?? [...panel.lines.flatMap(({ value }) => samples.map(value)), ...overlaySamples.map(ownPanelLine.value)]).filter((v): v is number => v != null);
            const [min, max] = panelBars ? withBarFloor(panel.extent(values), panel.inverted) : panel.extent(values);
            const y = (value: number) => {
              const fraction = (value - min) / (max - min);
              return top + (panel.inverted ? fraction : 1 - fraction) * panelHeight;
            };
            const overlayPath = overlaySamples.length > 0 ? pathFor(overlaySamples, ownPanelLine.value, sampleX, y) : null;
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
                      d={`${pathFor(samples, (s) => s.altitudeM, sampleX, elevationY)} L${sampleX(raceSamples[raceSamples.length - 1])},${top + panelHeight} L${MARGIN.left},${top + panelHeight} Z`}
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
                {beers.length > 0 && !panelBars && (
                  <g clipPath={`url(#${clipId})`}>
                    {beers.map((beer) => {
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
                    style={{ fill: `var(${comparison.colorVar})` }}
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
                      markerColorVar={comparison?.colorVar}
                      spanX={spanX}
                      y={y}
                      top={top}
                      bottom={top + panelHeight}
                      highlightedId={hoveredBar?.id}
                    />
                  ) : (
                    <>
                      {overlayPath && comparison && (
                        <path d={overlayPath} fill="none" style={{ stroke: `var(${comparison.colorVar})` }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                      )}
                      {panel.lines.map(({ colorVar, value }) => (
                        <path key={colorVar} d={pathFor(samples, value, sampleX, y)} fill="none" style={{ stroke: `var(${colorVar})` }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                      ))}
                    </>
                  )}
                </g>
                {!panelBars &&
                  hoveredSample &&
                  panel.lines.map(({ colorVar, value }) => {
                    const hoveredValue = value(hoveredSample);
                    return hoveredValue == null ? null : (
                      <circle
                        key={colorVar}
                        cx={sampleX(hoveredSample)}
                        cy={Math.min(top + panelHeight, Math.max(top, y(hoveredValue)))}
                        r={4}
                        style={{ fill: `var(${colorVar})`, stroke: "var(--chart-surface)" }}
                        strokeWidth={2}
                      />
                    );
                  })}
              </g>
            );
          })}

          {axis.ticks(firstValue, lastValue, Math.max(2, Math.floor(plotWidth / 80)), units).map(({ value, label }) => (
            <text key={value} x={x(value)} y={height - 8} textAnchor="middle" className="fill-[var(--chart-text)] text-[11px] tabular-nums">
              {label}
            </text>
          ))}

          {hoveredSample && (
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
              if (bars) onHoverSegment(null);
              else onCursorChange(null);
            }}
            onDoubleClick={handleDoubleClick}
          />
        </svg>

        {hoveredBar && (
          <BarTooltip
            bar={hoveredBar}
            panels={panels}
            comparisonPace={comparison ? comparisonPace(hoveredBar) : undefined}
            comparison={comparison}
            left={(spanX(hoveredBar)[0] + spanX(hoveredBar)[1]) / 2}
            containerWidth={width}
          />
        )}
        {!bars && hoveredSample && !isCursorReplay && (
          <ChartTooltip
            sample={hoveredSample}
            clockSec={hoveredSample.elapsedSec - allSamples[0].elapsedSec}
            runners={sameTimes ? runnersAt(comparisons, sameTimes, hoveredSample) : []}
            comparisonSample={hoveredComparisonSample}
            comparisonColorVar={comparison?.colorVar}
            panels={panels}
            showsElevation={showsElevation}
            beerLabel={beers.find((beer) => hoveredSample.elapsedSec >= beer.startSec && hoveredSample.elapsedSec <= beer.endSec)?.label}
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
      <span className={classMerge("inline-block w-3", isArea ? "h-2 rounded-sm" : "h-0.5")} style={{ background: `var(${colorVar})` }} />
      <span className="font-semibold">{value}</span>
      <span className="text-muted">{label}</span>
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

/** How far a runner had got at the hovered time. */
type RunnerDistance = { label: string; colorVar: string; distanceM: number };

function runnersAt(comparisons: EntrantComparison[], sameTimes: Map<string, SameTime>, sample: ChartSample): RunnerDistance[] {
  const others = comparisons.flatMap(({ id, label, colorVar }) => {
    const gap = sameTimes.get(id)?.gaps.find((candidate) => candidate.elapsedSec === sample.elapsedSec);
    return gap ? [{ label, colorVar, distanceM: gap.positionM }] : [];
  });
  return [{ label: comparisons[0].referenceLabel, colorVar: REFERENCE_COLOR_VAR, distanceM: sample.distanceM }, ...others];
}

function ChartTooltip({
  sample,
  clockSec,
  runners,
  comparisonSample,
  comparisonColorVar,
  panels,
  showsElevation,
  beerLabel,
  units,
  left,
  containerWidth,
}: {
  sample: ChartSample;
  /** Race time, counted from the start even if the watch was started earlier. */
  clockSec: number;
  /** Where each runner was when comparing at the same time; empty otherwise, when the distance heads the tooltip. */
  runners: RunnerDistance[];
  comparisonSample: ChartSample | null;
  comparisonColorVar: string | undefined;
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
      className="pointer-events-none absolute top-2 rounded-md border border-floating-border bg-floating/95 px-3 py-2 text-xs shadow-sm"
      style={flipToLeft ? { right: containerWidth - left + 10 } : { left: left + 10 }}
    >
      <p className="mb-1 tabular-nums text-muted">
        {beerLabel && `${beerLabel} · `}
        {runners.length === 0 && `${formatDistance(sample.distanceM, units)} ${units} · `}
        {formatDuration(clockSec)}
      </p>
      {runners.map(({ label, colorVar, distanceM }) => (
        <TooltipRow key={colorVar} colorVar={colorVar} value={`${formatDistance(distanceM, units)} ${units}`} label={label} />
      ))}
      {panels.map((panel) => {
        const comparisonValue = panel.comparable && comparisonSample ? panel.lines[0].value(comparisonSample) : undefined;
        return (
          <Fragment key={panel.title}>
            {panel.lines.map(({ colorVar, label, value }) => {
              const lineValue = value(sample);
              return lineValue == null ? null : <TooltipRow key={colorVar} colorVar={colorVar} value={panel.format(lineValue)} label={label} />;
            })}
            {comparisonValue != null && comparisonColorVar && (
              <TooltipRow colorVar={comparisonColorVar} value={panel.format(comparisonValue)} label={panel.lines[0].label} />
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
  markerColorVar,
  spanX,
  y,
  top: panelTop,
  bottom,
  highlightedId,
}: {
  bars: Segment[];
  value: (segment: Segment) => number | undefined;
  markerValue?: (segment: Segment) => number | undefined;
  markerColorVar?: string;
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
          <line x1={left} x2={left + width} y1={y(marker)} y2={y(marker)} style={{ stroke: `var(${markerColorVar})` }} strokeWidth={2.5} />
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
  comparison,
  left,
  containerWidth,
}: {
  bar: Segment;
  panels: Panel[];
  comparisonPace: number | undefined;
  comparison: EntrantComparison | null;
  left: number;
  containerWidth: number;
}) {
  const flipToLeft = left > containerWidth - 180;
  return (
    <div
      className="pointer-events-none absolute top-2 rounded-md border border-floating-border bg-floating/95 px-3 py-2 text-xs shadow-sm"
      style={flipToLeft ? { right: containerWidth - left + 10 } : { left: left + 10 }}
    >
      <p className="mb-1 tabular-nums text-muted">
        {bar.label} · {formatDuration(bar.durationSec)}
      </p>
      {panels.map((panel) => {
        const value = panel.barValue?.(bar);
        return (
          <Fragment key={panel.title}>
            {value != null && <TooltipRow colorVar={REFERENCE_COLOR_VAR} value={panel.format(value)} label={panel.lines[0].label} />}
            {panel.key === "pace" && comparison && comparisonPace != null && (
              <TooltipRow colorVar={comparison.colorVar} value={panel.format(comparisonPace)} label={`${comparison.label} pace`} />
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

/** Samples between two axis values plus one either side, so lines run to the chart edges. */
function samplesInView(samples: ChartSample[], axis: ChartAxis, firstValue: number, lastValue: number): ChartSample[] {
  const firstInside = samples.findIndex((sample) => axis.valueOf(sample) >= firstValue);
  const lastInside = samples.findLastIndex((sample) => axis.valueOf(sample) <= lastValue);
  return samples.slice(Math.max(0, firstInside - 1), lastInside + 2);
}

function orderedRange(aM: number, bM: number): DistanceRange {
  return { startDistanceM: Math.min(aM, bM), endDistanceM: Math.max(aM, bM) };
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
