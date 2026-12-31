import { formatDuration, formatGap } from "@/lib/format";
import { paceInUnits, type Units } from "@/lib/units";
import { averageTempC, coolPaceSecPerKm, type ConditionsResult } from "@/lib/weather/raceConditions";
import type { RaceSummary } from "./raceSummary";

export type RaceMetricKey = "time" | "pace" | "gap" | "heartRate" | "temperature" | "adjustedPace" | "metresPerBeat" | "secondHalf";

/** One number to compare races by. */
export type RaceMetric = {
  key: RaceMetricKey;
  label: string;
  /** Explains the number where its name doesn't. */
  title?: string;
  unit?: (units: Units) => string;
  /** Undefined while the weather is loading, or when the race didn't record what it needs. */
  value: (summary: RaceSummary, conditions: ConditionsResult | undefined) => number | undefined;
  format: (value: number, units: Units) => string;
  /** Unset where neither way is an improvement on its own, like heart rate. */
  better?: "lower" | "higher";
};

const perUnit = (units: Units) => `/${units}`;
const formatPace = (secPerKm: number, units: Units) => formatDuration(paceInUnits(secPerKm, units));

export const RACE_METRICS: RaceMetric[] = [
  { key: "time", label: "Time", value: ({ totalSec }) => totalSec, format: formatDuration, better: "lower" },
  { key: "pace", label: "Pace", unit: perUnit, value: ({ paceSecPerKm }) => paceSecPerKm, format: formatPace, better: "lower" },
  {
    key: "gap",
    label: "GAP",
    title: "Grade-adjusted pace: the flat-ground pace for the same effort",
    unit: perUnit,
    value: ({ gapPaceSecPerKm }) => gapPaceSecPerKm,
    format: formatPace,
    better: "lower",
  },
  { key: "heartRate", label: "HR", title: "Average heart rate, bpm", value: ({ avgHeartRateBpm }) => avgHeartRateBpm, format: (bpm) => String(Math.round(bpm)) },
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
    title: "What the same effort would have given on flat ground in cool weather. An estimate: heat slows some runners more than others.",
    unit: perUnit,
    value: ({ gapPaceSecPerKm, paceSecPerKm }, conditions) => (hasWeather(conditions) ? coolPaceSecPerKm(gapPaceSecPerKm ?? paceSecPerKm, conditions) : undefined),
    format: formatPace,
    better: "lower",
  },
  {
    key: "metresPerBeat",
    label: "m/beat",
    title: "Metres of flat ground covered per heartbeat. It rises with fitness, however hard the race was run.",
    value: ({ metresPerBeat }) => metresPerBeat,
    format: (metres) => metres.toFixed(2),
    better: "higher",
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
