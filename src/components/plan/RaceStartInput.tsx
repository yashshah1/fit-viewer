"use client";

import type { RaceConditions } from "@/lib/weather/raceWeather";
import { WeatherPopover } from "../RaceWeather";
import { formatClock } from "./planText";

export type ForecastStatus =
  | { kind: "none" | "loading" | "failed" | "passed" | "ready" }
  | { kind: "later"; opensOn: string };

type Props = {
  startLocal: string;
  onStartChange: (startLocal: string) => void;
  status: ForecastStatus;
  /** Null until a forecast has loaded, or when it stops before the race does. */
  conditions: RaceConditions | null;
  goalSec: number | null;
  /** The part of the goal time that's down to the heat. */
  weatherCostSec: number;
};

/** Less than this over a race is within the forecast's own error. */
const NEGLIGIBLE_COST_SHARE = 0.003;

/** When the race starts, and what the forecast for it does to the plan. */
export function RaceStartInput({ startLocal, onStartChange, status, conditions, goalSec, weatherCostSec }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
      <label className="flex items-center gap-2">
        Race starts
        <input
          type="datetime-local"
          value={startLocal}
          onChange={(event) => onStartChange(event.target.value)}
          className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 tabular-nums dark:border-zinc-700 dark:scheme-dark"
        />
      </label>
      {conditions && <WeatherPopover conditions={conditions} />}
      <span aria-live="polite">{statusText(status, conditions, goalSec, weatherCostSec)}</span>
    </div>
  );
}

function statusText(status: ForecastStatus, conditions: RaceConditions | null, goalSec: number | null, weatherCostSec: number): string {
  switch (status.kind) {
    case "none":
      return "Add the start to plan for the weather.";
    case "loading":
      return "Loading the forecast…";
    case "failed":
      return "Couldn't load the forecast, so the plan leaves the weather out.";
    case "passed":
      return "This date has passed, so there's no forecast to plan with.";
    case "later":
      return `The forecast for this day opens on ${formatDate(status.opensOn)}.`;
    case "ready":
      if (!conditions) return "The forecast doesn't cover the whole race yet.";
      if (goalSec == null) return "";
      if (weatherCostSec / goalSec < NEGLIGIBLE_COST_SHARE) return "Cool enough not to slow you down.";
      return `Heat adds about ${Math.max(1, Math.round(weatherCostSec / 60))} min: ${formatClock(goalSec, goalSec)} here is like ${formatClock(goalSec - weatherCostSec, goalSec)} on a cool day. The warmest legs are planned slower.`;
  }
}

const formatDate = (date: string) => new Date(`${date}T00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long", timeZone: "UTC" });
