"use client";

import { useId, useState, type ReactNode } from "react";
import type { Segment } from "@/lib/analysis/segment";
import { comparisonTimeForSpan, type Comparison } from "@/lib/compare/comparison";
import { formatDuration } from "@/lib/format";
import { formatDistance, paceInUnits, type Units } from "@/lib/units";
import { ComparisonBar, ComparisonBarHeader } from "./ComparisonBar";

export type SegmentTab = {
  id: string;
  label: string;
  segments: Segment[];
  footer?: ReactNode;
};

type Props = {
  tabs: SegmentTab[];
  units: Units;
  comparison: Comparison | null;
  isCollapsed: boolean;
  onCollapsedChange: (isCollapsed: boolean) => void;
  hoveredSegmentId: string | null;
  onHoverSegment: (segmentId: string | null) => void;
};

type Column = {
  header: string;
  title?: string;
  /** Null shows a dash; a column whose values are all null is hidden. */
  value: (segment: Segment) => string | null;
};

const statColumns = (units: Units): Column[] => [
  {
    header: `Pace /${units}`,
    // A stop covers a few metres of drift, so its pace is meaningless.
    value: (s) => (s.group === "stops" ? null : formatDuration(paceInUnits(s.paceSecPerKm, units))),
  },
  {
    header: `GAP /${units}`,
    title: "Grade-adjusted pace: the flat-ground pace for the same effort (Minetti energy-cost model)",
    value: (s) => (s.gapPaceSecPerKm == null ? null : formatDuration(paceInUnits(s.gapPaceSecPerKm, units))),
  },
  { header: "HR", title: "Average heart rate, bpm", value: (s) => rounded(s.avgHeartRateBpm) },
  { header: "Power", title: "Average power, W", value: (s) => rounded(s.avgPowerW) },
  { header: "Cad", title: "Average cadence while moving, steps per minute", value: (s) => rounded(s.avgCadenceSpm) },
  {
    header: "Elev m",
    title: "Metres climbed and descended",
    value: (s) => (s.ascentM == null ? null : `+${Math.round(s.ascentM)} −${Math.round(s.descentM ?? 0)}`),
  },
  {
    header: "Grade",
    title: "Average grade: net climb or descent over the distance",
    value: (s) => (isHill(s) ? formatGrade(s) : null),
  },
  {
    header: "m/h",
    title: "Vertical metres per hour: net climb (VAM) on climbs, net descent on descents",
    value: (s) => (isHill(s) ? rounded(netVerticalMPerHour(s)) : null),
  },
];

export function SegmentTable({ tabs, units, comparison, isCollapsed, onCollapsedChange, hoveredSegmentId, onHoverSegment }: Props) {
  const [activeTabId, setActiveTabId] = useState(tabs[0]?.id);
  const tableId = useId();
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  if (!activeTab) return null;

  const { segments } = activeTab;
  const columns = statColumns(units).filter((column) => segments.some((segment) => column.value(segment) != null));
  const groups = [...new Set(segments.map((segment) => segment.group))];
  const otherSecFor = (segment: Segment) =>
    // A stop's time depends on when the runner stood still, not on the course.
    !comparison || segment.group === "stops" ? null : comparisonTimeForSpan(comparison, segment.startDistanceM, segment.endDistanceM);
  const barScaleSec = Math.max(0, ...segments.map((segment) => {
    const otherSec = otherSecFor(segment);
    return otherSec == null ? 0 : Math.abs(otherSec - segment.durationSec);
  }));

  return (
    <div>
      <div className="mb-2 flex items-center gap-1 text-sm">
        <button
          type="button"
          aria-expanded={!isCollapsed}
          aria-controls={tableId}
          aria-label={isCollapsed ? "Show table" : "Hide table"}
          onClick={() => onCollapsedChange(!isCollapsed)}
          className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <svg viewBox="0 0 16 16" className={`h-4 w-4 transition-transform ${isCollapsed ? "-rotate-90" : ""}`} aria-hidden>
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {tabs.length === 1 && <span className="px-2 font-medium">{activeTab.label}</span>}
        {tabs.length > 1 && (
          <div role="tablist" className="flex gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tab.id === activeTab.id}
                onClick={() => {
                  setActiveTabId(tab.id);
                  onCollapsedChange(false);
                }}
                className={`rounded-md px-3 py-1 ${
                  tab.id === activeTab.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div id={tableId} hidden={isCollapsed}>
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="py-2 font-medium">Split</th>
                {comparison ? (
                  <>
                    <RaceTimeHeader colorVar="--chart-series" label={comparison.referenceLabel} />
                    <RaceTimeHeader colorVar="--chart-series-2" label={comparison.label} />
                    <th className="whitespace-nowrap py-2 pl-4 font-medium">
                      <ComparisonBarHeader referenceLabel={comparison.referenceLabel} label={comparison.label} />
                    </th>
                  </>
                ) : (
                  <th className="py-2 pl-3 text-right font-medium">Time</th>
                )}
                {columns.map((column) => (
                  <th key={column.header} title={column.title} className="whitespace-nowrap py-2 pl-3 text-right font-medium">
                    {column.header}
                  </th>
                ))}
                <th className="py-2 pl-3 text-right font-medium">{units}</th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group} className="border-t-2 border-zinc-300 dark:border-zinc-700">
                {segments
                  .filter((segment) => segment.group === group)
                  .map((segment) => {
                    const otherSec = otherSecFor(segment);
                    return (
                    <tr
                      key={segment.id}
                      tabIndex={0}
                      onMouseEnter={() => onHoverSegment(segment.id)}
                      onMouseLeave={() => onHoverSegment(null)}
                      onFocus={() => onHoverSegment(segment.id)}
                      onBlur={() => onHoverSegment(null)}
                      className={`cursor-default border-t border-zinc-200 outline-none first:border-t-0 dark:border-zinc-800 ${
                        hoveredSegmentId === segment.id ? "bg-orange-50 dark:bg-orange-950/40" : ""
                      }`}
                    >
                      <td className="whitespace-nowrap py-2 pl-1 font-medium">{segment.label}</td>
                      <td className="py-2 pl-3 text-right font-semibold">{formatDuration(segment.durationSec)}</td>
                      {comparison && (
                        <>
                          <td className="py-2 pl-3 text-right font-semibold">{formatOptionalDuration(otherSec)}</td>
                          <td className="whitespace-nowrap py-2 pl-4 text-xs">
                            <ComparisonBar
                              fasterBySec={otherSec == null ? null : otherSec - segment.durationSec}
                              scaleSec={barScaleSec}
                              referenceLabel={comparison.referenceLabel}
                              label={comparison.label}
                            />
                          </td>
                        </>
                      )}
                      {columns.map((column) => (
                        <td key={column.header} className="whitespace-nowrap py-2 pl-3 text-right text-zinc-600 dark:text-zinc-400">
                          {column.value(segment) ?? "–"}
                        </td>
                      ))}
                      <td className="whitespace-nowrap py-2 pl-3 pr-1 text-right text-zinc-600 dark:text-zinc-400">
                        {formatDistance(segment.startDistanceM, units, 1)}–{formatDistance(segment.endDistanceM, units, 1)}
                      </td>
                    </tr>
                    );
                  })}
              </tbody>
            ))}
          </table>
        </div>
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
