import { durationTicks, niceTicks } from "@/lib/chart/scale";
import { formatDuration, formatGap } from "@/lib/format";
import { paceInUnits, type Units } from "@/lib/units";
import { averageTempC, coolPaceSecPerKm, type ConditionsResult } from "@/lib/weather/raceConditions";
import type { RaceSummary } from "./raceSummary";

export type RaceMetricKey = "time" | "pace" | "gap" | "heartRate" | "temperature" | "adjustedPace" | "metresPerBeat" | "secondHalf";

/** One number to compare races by. */
export type RaceMetric = {
  key: RaceMetricKey;
  label: string;
  /** What a chart of it is called, where the table's header is too short to stand alone. */
  fullName?: string;
  /** Explains the number where its name doesn't. */
  title?: string;
  unit?: (units: Units) => string;
  /** Undefined while the weather is loading, or when the race didn't record what it needs. */
  value: (summary: RaceSummary, conditions: ConditionsResult | undefined) => number | undefined;
  format: (value: number, units: Units) => string;
  /** Unset where neither way is an improvement on its own, like heart rate. */
  better?: "lower" | "higher";
  /** Set for metrics worth following over time: how to space a chart's grid lines, in the value's own unit. */
  trendTicks?: (min: number, max: number, targetCount: number, units: Units) => number[];
};

/** Whole seconds in the viewer's own pace, which don't fall on whole seconds per km when that's per mile. */
const paceTicks: RaceMetric["trendTicks"] = (min, max, targetCount, units) =>
  durationTicks(paceInUnits(min, units), paceInUnits(max, units), targetCount).map((tick) => tick / paceInUnits(1, units));

const perUnit = (units: Units) => `/${units}`;
const formatPace = (secPerKm: number, units: Units) => formatDuration(paceInUnits(secPerKm, units));

export const RACE_METRICS: RaceMetric[] = [
  { key: "time", label: "Time", value: ({ totalSec }) => totalSec, format: formatDuration, better: "lower", trendTicks: durationTicks },
  { key: "pace", label: "Pace", unit: perUnit, value: ({ paceSecPerKm }) => paceSecPerKm, format: formatPace, better: "lower", trendTicks: paceTicks },
  {
    key: "gap",
    label: "GAP",
    fullName: "Grade-adjusted pace",
    title: "Grade-adjusted pace: the flat-ground pace for the same effort",
    unit: perUnit,
    value: ({ gapPaceSecPerKm }) => gapPaceSecPerKm,
    format: formatPace,
    better: "lower",
    trendTicks: paceTicks,
  },
  { key: "heartRate", label: "HR", fullName: "Heart rate", title: "Average heart rate, bpm", value: ({ avgHeartRateBpm }) => avgHeartRateBpm, format: (bpm) => String(Math.round(bpm)), trendTicks: niceTicks },
  {
    key: "temperature",
    label: "Temp",
    title: "Air temperature, averaged between the start and the finish",
    value: (_, conditions) => (hasWeather(conditions) ? averageTempC(conditions) : undefined),
    format: (tempC) => `${Math.round(tempC)} °C`,
  },
  {
    key: "adjustedPace",
    label: "Adjusted",
    fullName: "Adjusted pace",
    title: "What the same effort would have given on flat ground in cool weather. An estimate: heat slows some runners more than others.",
    unit: perUnit,
    value: ({ gapPaceSecPerKm, paceSecPerKm }, conditions) => (hasWeather(conditions) ? coolPaceSecPerKm(gapPaceSecPerKm ?? paceSecPerKm, conditions) : undefined),
    format: formatPace,
    better: "lower",
    trendTicks: paceTicks,
  },
  {
    key: "metresPerBeat",
    label: "m/beat",
    fullName: "Metres per heartbeat",
    title: "Metres of flat ground covered per heartbeat. It rises with fitness, however hard the race was run.",
    value: ({ metresPerBeat }) => metresPerBeat,
    format: (metres) => metres.toFixed(2),
    better: "higher",
    trendTicks: niceTicks,
  },
  {
    key: "secondHalf",
    label: "2nd half",
    title: "How much longer the second half took than the first",
    value: ({ secondHalfDiffSec }) => secondHalfDiffSec,
    format: (diffSec) => formatGap(diffSec),
  },
];

const hasWeather = (conditions: ConditionsResult | undefined) => conditions != null && conditions !== "unavailable";

/** The best value for a metric among races that can be compared; undefined with fewer than two, when nothing is best. */
export function bestValue({ better }: RaceMetric, values: (number | undefined)[]): number | undefined {
  const present = values.filter((value) => value != null);
  if (!better || present.length < 2) return undefined;
  return better === "lower" ? Math.min(...present) : Math.max(...present);
}
