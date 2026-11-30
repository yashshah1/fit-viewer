"use client";

import type { DistanceRange } from "@/lib/analysis/selection";
import { formatDistance, type Units } from "@/lib/units";
import { PANEL_LABELS, type ChartStyle, type PanelKey } from "./RaceChart";
import { SegmentedControl } from "./RaceControls";

type Props = {
  units: Units;
  chartStyle: ChartStyle;
  onChartStyleChange: (chartStyle: ChartStyle) => void;
  selection: DistanceRange | null;
  isZoomed: boolean;
  onToggleZoom: () => void;
  onClearSelection: () => void;
  hiddenPanels: PanelKey[];
  /** Panels this race has nothing to show in, like elevation on a flat track. */
  unavailablePanels: PanelKey[];
  onTogglePanel: (panel: PanelKey) => void;
  isSmoothed: boolean;
  onSmoothedChange: (isSmoothed: boolean) => void;
  smoothingWindowM: number;
  onShowShortcuts: () => void;
};

const CHART_STYLES: readonly ChartStyle[] = ["line", "bars"];
const chartStyleLabel = (style: ChartStyle) => (style === "line" ? "Line" : "Bars");

export function ChartToolbar(props: Props) {
  const { units, selection, hiddenPanels } = props;
  // Shortcut keys follow the full panel list, so they don't shift when a pill is left out.
  const panels = PANEL_LABELS.map((panel, index) => ({ ...panel, shortcutKey: index + 1 })).filter(
    ({ key }) => !props.unavailablePanels.includes(key),
  );
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-zinc-600 dark:text-zinc-400">
      <div className="flex flex-wrap gap-1" aria-label="Chart panels">
        {panels.map(({ key, label, shortcutKey }) => (
          <button
            key={key}
            type="button"
            aria-pressed={!hiddenPanels.includes(key)}
            title={`Show or hide ${label.toLowerCase()} (${shortcutKey})`}
            onClick={() => props.onTogglePanel(key)}
            className={`rounded-full border px-2.5 py-0.5 ${
              hiddenPanels.includes(key)
                ? "border-zinc-300 text-zinc-400 line-through dark:border-zinc-700"
                : "border-zinc-400 text-zinc-700 dark:border-zinc-500 dark:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p>
          {selection ? (
            <>
              Selected {formatDistance(selection.startDistanceM, units)}–{formatDistance(selection.endDistanceM, units)} {units}{" "}
              <button type="button" onClick={props.onToggleZoom} className="underline underline-offset-2">
                {props.isZoomed ? "Zoom out" : "Zoom in"}
              </button>{" "}
              ·{" "}
              <button type="button" onClick={props.onClearSelection} className="underline underline-offset-2">
                Clear
              </button>
            </>
          ) : (
            "Drag on the chart to select a stretch"
          )}
        </p>
        <SegmentedControl options={CHART_STYLES} value={props.chartStyle} onChange={props.onChartStyleChange} label={chartStyleLabel} />
        {/* Bars already average each row, so there's nothing to smooth. */}
        {props.chartStyle === "line" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={props.isSmoothed}
              onChange={(event) => props.onSmoothedChange(event.target.checked)}
              className="accent-zinc-900 dark:accent-zinc-100"
            />
            Smooth ({props.smoothingWindowM} m)
          </label>
        )}
        <button
          type="button"
          onClick={props.onShowShortcuts}
          aria-label="Keyboard shortcuts"
          className="h-6 w-6 rounded-full border border-zinc-300 text-xs dark:border-zinc-700"
        >
          ?
        </button>
      </div>
    </div>
  );
}
