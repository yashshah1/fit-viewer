import type { ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";
import { bestValue, RACE_METRICS } from "@/lib/compare/raceMetrics";
import type { DistanceGroup, RaceSummary } from "@/lib/compare/raceSummary";
import { formatDistance, type Units } from "@/lib/units";
import type { ConditionsResult } from "@/lib/weather/raceConditions";
import { RACE_TYPE_LABELS } from "../RaceControls";

type Props = {
  groups: DistanceGroup[];
  conditionsById: Map<string, ConditionsResult>;
  units: Units;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  /** What goes between a group's name and its races, such as its trend. */
  renderGroupChart: (group: DistanceGroup) => ReactNode;
  onOpen: (summary: RaceSummary) => void;
  /** Buttons at the end of a race's row. */
  renderActions: (summary: RaceSummary, group: DistanceGroup) => ReactNode;
};

/** One row per race in whole-race numbers, grouped by distance. The best of each group is in bold. */
export function SummaryTable({ groups, conditionsById, units, hoveredId, onHover, renderGroupChart, onOpen, renderActions }: Props) {
  const valueOf = (summary: RaceSummary, metric: (typeof RACE_METRICS)[number]) => metric.value(summary, conditionsById.get(summary.id));
  const metrics = RACE_METRICS.filter((metric) => groups.some(({ summaries }) => summaries.some((summary) => valueOf(summary, metric) != null)));
  const columnCount = metrics.length + 4;
  const numberCell = "whitespace-nowrap py-2 pl-4 text-right";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="py-2 font-medium">Date</th>
            <th className="py-2 pl-4 font-medium">Race</th>
            <th className="py-2 pl-4 text-right font-medium">{units}</th>
            {metrics.map(({ key, label, title, unit }) => (
              <th key={key} title={title} className="whitespace-nowrap py-2 pl-4 text-right font-medium">
                {label} {unit?.(units)}
              </th>
            ))}
            <th aria-label="Actions" />
          </tr>
        </thead>
        {groups.map((group) => {
          const chart = renderGroupChart(group);
          const best = new Map(metrics.map((metric) => [metric.key, bestValue(metric, group.summaries.map((summary) => valueOf(summary, metric)))]));
          return (
            <tbody key={group.id} className="border-t-2 border-zinc-300 dark:border-zinc-700">
              <tr>
                <th colSpan={columnCount} scope="rowgroup" className="pb-1 pt-4 text-base font-semibold">
                  <span className="sticky left-0">
                    {groupName(group, units)}
                    <span className="ml-2 text-sm font-normal text-muted">{group.summaries.length === 1 ? "1 race" : `${group.summaries.length} races`}</span>
                  </span>
                </th>
              </tr>
              {chart && (
                <tr>
                  <td colSpan={columnCount} className="py-2">
                    {/* On a narrow screen the table scrolls sideways, and the chart stays put at the screen's width. */}
                    <div className="sticky left-0 max-w-[calc(100vw-2rem)] sm:max-w-[calc(100vw-3rem)]">{chart}</div>
                  </td>
                </tr>
              )}
              {group.summaries.map((summary) => {
                const { id, race } = summary;
                return (
                  <tr
                    key={id}
                    onMouseEnter={() => onHover(id)}
                    onMouseLeave={() => onHover(null)}
                    className={classMerge("border-t border-zinc-200 dark:border-zinc-800", id === hoveredId && "bg-zinc-50 dark:bg-zinc-900")}
                  >
                    <td className="whitespace-nowrap py-2 text-zinc-600 dark:text-zinc-400">{formatRaceDate(race.startMs)}</td>
                    <td className="min-w-40 py-2 pl-4 font-medium">
                      <button type="button" onClick={() => onOpen(summary)} title="Open in Review" className="text-left hover:underline">
                        {race.name}
                      </button>
                    </td>
                    <td className={classMerge(numberCell, "text-zinc-600 dark:text-zinc-400")} title={distanceTitle(summary, units)}>
                      {formatDistance(summary.distanceM, units)}
                    </td>
                    {metrics.map((metric) => {
                      const value = valueOf(summary, metric);
                      const isLoading = value == null && !conditionsById.has(id) && (metric.key === "temperature" || metric.key === "adjustedPace");
                      return (
                        <td
                          key={metric.key}
                          className={classMerge(
                            numberCell,
                            value != null && value === best.get(metric.key) ? "font-bold" : "text-zinc-600 dark:text-zinc-400",
                          )}
                        >
                          {value == null ? isLoading ? "…" : "–" : metric.format(value, units)}
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap py-2 pl-4 text-right">{renderActions(summary, group)}</td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/** A race distance's own name, or how long the runs are. */
export function groupName({ kind, raceType, distanceM }: DistanceGroup, units: Units): string {
  if (raceType) return RACE_TYPE_LABELS[raceType];
  if (kind === "beer-mile") return RACE_TYPE_LABELS["beer-mile"];
  const length = `${formatDistance(distanceM, units, 1)} ${units}`;
  return kind === "trail" ? `Trail · ${length}` : length;
}

const formatRaceDate = (startMs: number) => new Date(startMs).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function distanceTitle({ isOfficialDistance, race: { track } }: RaceSummary, units: Units): string | undefined {
  if (!isOfficialDistance) return undefined;
  return `Official distance; the watch read ${formatDistance(track[track.length - 1].distanceM - track[0].distanceM, units)} ${units}`;
}
