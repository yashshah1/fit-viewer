"use client";

import { useId, type ReactNode } from "react";
import type { Segment } from "@/lib/analysis/segment";
import type { DistanceRange } from "@/lib/analysis/selection";
import { classMerge } from "@/lib/classMerge";
import { aheadAt, comparisonTimeForSpan } from "@/lib/compare/comparison";
import type { EntrantComparison } from "@/lib/compare/entrant";
import type { GapBy } from "@/lib/compare/gaps";
import type { StopTimes } from "@/lib/compare/matchStops";
import { REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { formatDuration } from "@/lib/format";
import { formatDistance, formatPace, paceInUnits, type PaceUnit, type Units } from "@/lib/units";
import { ComparisonBar, ComparisonBarHeader } from "./ComparisonBar";
import { biggestGapSec, biggestStopGapSec, GapCells, GapHeaders, StopCells } from "./GapColumns";
import { SegmentedControl } from "./RaceControls";
import { useStoredState } from "./useStoredState";

export type SegmentTab = {
  id: string;
  label: string;
  segments: Segment[];
  /** Rows follow one another from start to finish, so a running lead means something at each row's end. */
  isSequential?: boolean;
  /** Controls for this tab's rows, shown beside the tab names. */
  toolbar?: ReactNode;
  footer?: ReactNode;
  /** Overrides the usual column order. */
  columnOrder?: ColumnKey[];
  /** Each row's time in every race, when it can't be read off the course (stops). Keyed by segment id. */
  comparisonTimes?: Map<string, StopTimes>;
  /** A first row the watch didn't record, listed anyway so the rows after it keep their numbers. */
  unrecordedFirstRow?: string;
};

type Props = {
  tabs: SegmentTab[];
  activeTab: SegmentTab;
  onActiveTabChange: (tabId: string) => void;
  units: Units;
  paceUnit: PaceUnit;
  /** Every race compared with this one. With two or more, each gets a column of gaps. */
  comparisons: EntrantComparison[];
  /** The one shown on its own, as times and bars, where there's no room or data for a column each. */
  comparison: EntrantComparison | null;
  onFocusComparison: (id: string) => void;
  /** Columns that mean nothing for this race, like GAP and elevation on a flat track. */
  hiddenColumns: ColumnKey[];
  isCollapsed: boolean;
  onCollapsedChange: (isCollapsed: boolean) => void;
  hoveredSegmentId: string | null;
  onHoverSegment: (segmentId: string | null) => void;
  selection: DistanceRange | null;
  onSelectSegment: (segment: Segment) => void;
};

/**
 * The row names stay in view while the stats scroll sideways. Rows carry an opaque background
 * for the cell to inherit, so scrolled numbers don't show through it.
 */
const STICKY_CELL = "sticky left-0 z-10 bg-inherit pr-3 shadow-[inset_-1px_0_0_var(--chart-grid)]";

export type ColumnKey = "distance" | "pace" | "gap" | "heartRate" | "power" | "cadence" | "stepLength" | "groundContact" | "elevation" | "grade" | "verticalRate" | "calories";

/** Every tab's columns unless it sets its own; distance only means something for uneven sections like Terrain. */
export const DEFAULT_COLUMN_ORDER: ColumnKey[] = ["pace", "gap", "heartRate", "power", "cadence", "elevation", "stepLength", "groundContact", "grade", "verticalRate", "calories"];

type Column = {
  key: ColumnKey;
  header: string;
  title?: string;
  /** Null shows a dash; a column whose values are all null is hidden. */
  value: (segment: Segment) => string | null;
};

/** A stop or a beer covers a few metres of drift, so its pace, power, cadence and climbing say nothing. */
const isStandingStill = (segment: Segment) => segment.group === "stops" || segment.beerMileLeg === "beer";

const statColumns = (units: Units, paceUnit: PaceUnit): Column[] => [
  {
    key: "distance",
    header: `Dist ${units}`,
    title: "Length of the section",
    value: (s) => formatDistance(s.endDistanceM - s.startDistanceM, units, 1),
  },
  {
    key: "pace",
    header: `Pace /${paceUnit}`,
    value: (s) => (isStandingStill(s) ? null : formatPace(paceInUnits(s.paceSecPerKm, paceUnit), paceUnit)),
  },
  {
    key: "gap",
    header: `GAP /${paceUnit}`,
    title: "Grade-adjusted pace: the flat-ground pace for the same effort",
    value: (s) => (s.gapPaceSecPerKm == null ? null : formatPace(paceInUnits(s.gapPaceSecPerKm, paceUnit), paceUnit)),
  },
  { key: "heartRate", header: "HR", title: "Average heart rate, bpm", value: (s) => rounded(s.avgHeartRateBpm) },
  { key: "power", header: "Power", title: "Average power, W", value: (s) => (isStandingStill(s) ? null : rounded(s.avgPowerW)) },
  {
    key: "cadence",
    header: "Cad",
    title: "Average cadence while moving, steps per minute",
    value: (s) => (isStandingStill(s) ? null : rounded(s.avgCadenceSpm)),
  },
  {
    key: "stepLength",
    header: "Step m",
    title: "Average length of one step",
    value: (s) => (isStandingStill(s) ? null : (s.avgStepLengthM?.toFixed(2) ?? null)),
  },
  {
    key: "groundContact",
    header: "GCT",
    title: "Ground contact time: how long each foot stays on the ground, in milliseconds",
    value: (s) => (isStandingStill(s) ? null : rounded(s.avgGroundContactMs)),
  },
  {
    key: "elevation",
    header: "Elev m",
    title: "Metres climbed and descended",
    value: (s) => (s.ascentM == null || isStandingStill(s) ? null : `+${Math.round(s.ascentM)} −${Math.round(s.descentM ?? 0)}`),
  },
  {
    key: "grade",
    header: "Grade",
    title: "Average grade: net climb or descent over the distance",
    value: (s) => (isHill(s) ? formatGrade(s) : null),
  },
  {
    key: "verticalRate",
    header: "m/h",
    title: "Vertical metres per hour: net climb (VAM) on climbs, net descent on descents",
    value: (s) => (isHill(s) ? rounded(netVerticalMPerHour(s)) : null),
  },
  {
    key: "calories",
    header: "kcal",
    title: "Calories: the watch's total for the race, shared out by the power (or grade-adjusted distance) in each row",
    value: (s) => rounded(s.caloriesKcal),
  },
];

const GAP_BY: readonly GapBy[] = ["split", "running"];
const GAP_BY_LABELS: Record<GapBy, string> = { split: "Per split", running: "Running" };
const isGapBy = (value: unknown): value is GapBy => GAP_BY.some((option) => option === value);

export function SegmentTable({
  tabs,
  activeTab,
  onActiveTabChange,
  units,
  paceUnit,
  comparisons,
  comparison,
  onFocusComparison,
  hiddenColumns,
  isCollapsed,
  onCollapsedChange,
  hoveredSegmentId,
  onHoverSegment,
  selection,
  onSelectSegment,
}: Props) {
  const tableId = useId();
  const { segments } = activeTab;
  const columnsByKey = new Map(statColumns(units, paceUnit).map((column) => [column.key, column]));
  const columns = (activeTab.columnOrder ?? DEFAULT_COLUMN_ORDER)
    .filter((key) => !hiddenColumns.includes(key))
    .map((key) => columnsByKey.get(key)!)
    .filter((column) => segments.some((segment) => column.value(segment) != null));
  const showsLead = activeTab.isSequential === true;
  const [storedGapBy, setGapBy] = useStoredState<GapBy>("gapBy", "split", isGapBy);
  // Rows that overlap or skip about have no running total.
  const gapBy = showsLead ? storedGapBy : "split";
  const showsGaps = comparisons.length > 1;
  const { comparisonTimes } = activeTab;
  const biggestSec = showsGaps ? (comparisonTimes ? biggestStopGapSec(segments, comparisonTimes, comparisons) : biggestGapSec(segments, comparisons, gapBy)) : 0;
  const groups = [...new Set(segments.map((segment) => segment.group))];
  // A stop's label already says where it was, and its start and end are the same spot.
  const showsDistanceRange = segments.some((segment) => segment.group !== "stops");
  /** This race's time and the shown one's. */
  const timesFor = (segment: Segment): { referenceSec: number | null; otherSec: number | null } => {
    const stopTimes = comparisonTimes?.get(segment.id);
    if (stopTimes) return { referenceSec: stopTimes.referenceSec, otherSec: (comparison && stopTimes.otherSecById.get(comparison.id)) ?? null };
    // A beer in official mode covers no distance, so the other race's time can't be read off the course.
    const canTime = comparison != null && !isStandingStill(segment);
    return {
      referenceSec: segment.durationSec,
      otherSec: canTime ? comparisonTimeForSpan(comparison, segment.startDistanceM, segment.endDistanceM) : null,
    };
  };
  const isSelected = (segment: Segment) =>
    selection != null &&
    Math.abs(segment.startDistanceM - selection.startDistanceM) < 0.5 &&
    Math.abs(segment.endDistanceM - selection.endDistanceM) < 0.5;
  // Opaque colours, since the sticky first cell inherits them and must hide the cells scrolling under it.
  const rowBackground = (segment: Segment) =>
    isSelected(segment)
      ? "bg-orange-100 dark:bg-[#3a1a0c]"
      : hoveredSegmentId === segment.id
        ? "bg-orange-50 dark:bg-[#210e09]"
        : "bg-[var(--background)]";
  const barScaleSec = Math.max(
    0,
    ...segments.map((segment) => {
      const { referenceSec, otherSec } = timesFor(segment);
      return referenceSec == null || otherSec == null ? 0 : Math.abs(otherSec - referenceSec);
    }),
  );

  return (
    // min-w-0 and min-h-0 let the table scroll inside its pane instead of stretching it.
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="mb-2 flex shrink-0 flex-wrap items-center gap-1 text-sm">
        <button
          type="button"
          aria-expanded={!isCollapsed}
          aria-controls={tableId}
          aria-label={isCollapsed ? "Show table" : "Hide table"}
          onClick={() => onCollapsedChange(!isCollapsed)}
          className="rounded-md p-1 text-muted hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <svg viewBox="0 0 16 16" className={classMerge("h-4 w-4 transition-transform", isCollapsed && "-rotate-90")} aria-hidden>
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {!isCollapsed && tabs.length === 1 && <span className="px-2 font-medium">{activeTab.label}</span>}
        {!isCollapsed && tabs.length > 1 && (
          <div role="tablist" className="flex flex-wrap gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tab.id === activeTab.id}
                onClick={() => {
                  onActiveTabChange(tab.id);
                  onCollapsedChange(false);
                }}
                className={classMerge(
                  "rounded-md px-3 py-1",
                  tab.id === activeTab.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
        {!isCollapsed && (activeTab.toolbar || (showsGaps && showsLead)) && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {showsGaps && showsLead && <SegmentedControl options={GAP_BY} value={gapBy} onChange={setGapBy} label={(option) => GAP_BY_LABELS[option]} />}
            {activeTab.toolbar}
          </div>
        )}
      </div>
      <div id={tableId} hidden={isCollapsed} className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="sticky top-0 z-20 text-xs uppercase tracking-wide text-muted">
            <tr className="bg-[var(--background)]">
              <th className={classMerge(STICKY_CELL, "py-2 font-medium")}>Split</th>
              {showsGaps && comparison ? (
                <>
                  <RaceTimeHeader colorVar={REFERENCE_COLOR_VAR} label={comparison.referenceLabel} />
                  <GapHeaders comparisons={comparisons} focusedId={comparison.id} onFocus={onFocusComparison} />
                </>
              ) : comparison ? (
                <>
                  <RaceTimeHeader colorVar={REFERENCE_COLOR_VAR} label={comparison.referenceLabel} />
                  <RaceTimeHeader colorVar={comparison.colorVar} label={comparison.label} />
                  <th className="whitespace-nowrap py-2 pl-4 font-medium">
                    <ComparisonBarHeader referenceLabel={comparison.referenceLabel} label={comparison.label} />
                  </th>
                  {showsLead && (
                    <th
                      title={`How far ${comparison.referenceLabel} led (+) or trailed (−) ${comparison.label} at the end of each row`}
                      className="whitespace-nowrap py-2 pl-3 text-right font-medium"
                    >
                      Lead
                    </th>
                  )}
                </>
              ) : (
                <th className="py-2 pl-3 text-right font-medium">Time</th>
              )}
              {columns.map((column) => (
                <th key={column.key} title={column.title} className="whitespace-nowrap py-2 pl-3 text-right font-medium">
                  {column.header}
                </th>
              ))}
              {showsDistanceRange && <th className="py-2 pl-3 text-right font-medium">{units}</th>}
            </tr>
          </thead>
          {groups.map((group, groupIndex) => (
            <tbody key={group} className="border-t-2 border-zinc-300 dark:border-zinc-700">
              {groupIndex === 0 && activeTab.unrecordedFirstRow && (
                <tr className="bg-[var(--background)] text-muted">
                  <td className={classMerge(STICKY_CELL, "whitespace-nowrap py-2 pl-1 font-medium")}>{activeTab.unrecordedFirstRow}</td>
                  <td className="whitespace-nowrap py-2 pl-3 text-right italic">not recorded</td>
                </tr>
              )}
              {segments
                .filter((segment) => segment.group === group)
                .map((segment) => {
                  const { referenceSec, otherSec } = timesFor(segment);
                  const stopTimes = comparisonTimes?.get(segment.id);
                  return (
                    <tr
                      key={segment.id}
                      tabIndex={0}
                      onMouseEnter={() => onHoverSegment(segment.id)}
                      onMouseLeave={() => onHoverSegment(null)}
                      onFocus={() => onHoverSegment(segment.id)}
                      onBlur={() => onHoverSegment(null)}
                      onClick={() => onSelectSegment(segment)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        onSelectSegment(segment);
                      }}
                      aria-selected={isSelected(segment)}
                      className={classMerge("cursor-pointer border-t border-zinc-200 outline-none first:border-t-0 dark:border-zinc-800", rowBackground(segment))}
                    >
                      <td className={classMerge(STICKY_CELL, "whitespace-nowrap py-2 pl-1 font-medium")}>{segment.label}</td>
                      <td className={classMerge("py-2 pl-3 text-right font-semibold", showsGaps && "pr-1.5")}>{formatOptionalDuration(referenceSec)}</td>
                      {showsGaps && !stopTimes && <GapCells segment={segment} comparisons={comparisons} gapBy={gapBy} biggestSec={biggestSec} />}
                      {showsGaps && stopTimes && <StopCells segment={segment} times={stopTimes} comparisons={comparisons} biggestSec={biggestSec} />}
                      {comparison && !showsGaps && (
                        <>
                          <td className="py-2 pl-3 text-right font-semibold">{formatOptionalDuration(otherSec)}</td>
                          <td className="whitespace-nowrap py-2 pl-4 text-xs">
                            <ComparisonBar
                              fasterBySec={referenceSec == null || otherSec == null ? null : otherSec - referenceSec}
                              scaleSec={barScaleSec}
                              referenceLabel={comparison.referenceLabel}
                              label={comparison.label}
                              colorVar={comparison.colorVar}
                            />
                          </td>
                          {showsLead && (
                            <td className="whitespace-nowrap py-2 pl-3 text-right">
                              <RunningGap aheadSec={aheadAt(comparison, segment.endDistanceM, segment.endSec)} otherColorVar={comparison.colorVar} />
                            </td>
                          )}
                        </>
                      )}
                      {columns.map((column) => (
                        <td key={column.key} className="whitespace-nowrap py-2 pl-3 text-right text-zinc-600 dark:text-zinc-400">
                          {column.value(segment) ?? "–"}
                        </td>
                      ))}
                      {showsDistanceRange && (
                        <td className="whitespace-nowrap py-2 pl-3 pr-1 text-right text-zinc-600 dark:text-zinc-400">
                          {formatDistance(segment.startDistanceM, units, 1)}–{formatDistance(segment.endDistanceM, units, 1)}
                        </td>
                      )}
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
        {activeTab.footer}
      </div>
    </div>
  );
}

/** The comparison race's time over the same stretch of course, as a signed difference. */
function RaceTimeHeader({ colorVar, label }: { colorVar: string; label: string }) {
  return (
    <th className="whitespace-nowrap py-2 pl-3 text-right font-medium normal-case">
      <span className="mr-1.5 inline-block h-0.5 w-3 align-middle" style={{ background: `var(${colorVar})` }} />
      {label}
    </th>
  );
}

/** Coloured like the comparison bars: the reference's colour while it leads, the other race's while it trails. */
function RunningGap({ aheadSec, otherColorVar }: { aheadSec: number | null; otherColorVar: string }) {
  if (aheadSec == null) return "–";
  const roundedSec = Math.round(aheadSec);
  if (roundedSec === 0) return <span className="text-muted">0:00</span>;
  const colorVar = roundedSec > 0 ? REFERENCE_COLOR_VAR : otherColorVar;
  return (
    <span className="font-medium" style={{ color: `var(${colorVar})` }}>
      {roundedSec > 0 ? "+" : "−"}
      {formatDuration(Math.abs(roundedSec))}
    </span>
  );
}

function formatOptionalDuration(seconds: number | null): string {
  return seconds == null ? "–" : formatDuration(seconds);
}

function rounded(value: number | undefined): string | null {
  return value == null ? null : String(Math.round(value));
}

const isHill = (segment: Segment) => segment.terrain === "climb" || segment.terrain === "descent";

function formatGrade(segment: Segment): string | null {
  if (segment.ascentM == null || segment.descentM == null) return null;
  const gradePercent = ((segment.ascentM - segment.descentM) / (segment.endDistanceM - segment.startDistanceM)) * 100;
  return `${gradePercent >= 0 ? "+" : "−"}${Math.abs(gradePercent).toFixed(1)}%`;
}

function netVerticalMPerHour(segment: Segment): number | undefined {
  if (segment.ascentM == null || segment.descentM == null) return undefined;
  return (Math.abs(segment.ascentM - segment.descentM) / segment.durationSec) * 3600;
}
