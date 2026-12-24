import type { Position } from "@/lib/geo";
import { hourlyParams, isOpenMeteoResponse, readingAt, type OpenMeteoLocation, type RaceWindow } from "./raceWeather";

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
/** Open-Meteo refuses a request for any day past this. */
export const FORECAST_DAYS_AHEAD = 15;
/** Covers a race that runs through two nights. */
const DAYS_FETCHED = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

type ForecastLocation = OpenMeteoLocation & { utc_offset_seconds: number };
/** Hour by hour at the start and the finish. */
export type RaceForecast = [ForecastLocation, ForecastLocation];

const dateOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Whether a race on this day has a forecast yet. Dates are "2026-08-15" strings in the course's own time zone;
 * `opensOn` is the day one becomes available.
 */
export function forecastAvailability(raceDate: string, today: string): { kind: "open" } | { kind: "passed" } | { kind: "later"; opensOn: string } {
  if (raceDate < today) return { kind: "passed" };
  const opensOn = dateOf(Date.parse(raceDate) - FORECAST_DAYS_AHEAD * DAY_MS);
  return opensOn <= today ? { kind: "open" } : { kind: "later", opensOn };
}

export function forecastUrl(start: Position, finish: Position, raceDate: string, today: string): string {
  const lastDate = Math.min(Date.parse(raceDate) + (DAYS_FETCHED - 1) * DAY_MS, Date.parse(today) + FORECAST_DAYS_AHEAD * DAY_MS);
  const params = hourlyParams(start, finish, raceDate, dateOf(lastDate));
  // The course's own time zone, so the days asked for are the days there and not in Greenwich.
  params.set("timezone", "auto");
  return `${FORECAST_URL}?${params}`;
}

export async function fetchForecast(url: string): Promise<RaceForecast> {
  const response = await fetch(url);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok || !isForecast(body)) throw new Error("Open-Meteo did not return a forecast.");
  return body;
}

const isForecast = (body: unknown): body is RaceForecast =>
  isOpenMeteoResponse(body) && (body as Partial<ForecastLocation>[]).every((location) => typeof location.utc_offset_seconds === "number");

/** `startLocal` is a time on the wall at the start line, as "2026-08-15T07:00". */
export function forecastWindow(forecast: RaceForecast, startLocal: string, raceSec: number, start: Position, finish: Position): RaceWindow {
  const startMs = Date.parse(`${startLocal}Z`) - forecast[0].utc_offset_seconds * 1000;
  return { startMs, finishMs: startMs + raceSec * 1000, start, finish };
}

/**
 * How much slower runners go by air temperature plus dew point in °F, from coach Mark Hadley's chart: no
 * effect up to 100, then these at the top of each band. Dew point counts because sweat stops cooling in humid air.
 */
const HEAT_SLOWDOWNS: [tempPlusDewPointF: number, slowdown: number][] = [
  [100, 0],
  [110, 0.005],
  [120, 0.01],
  [130, 0.02],
  [140, 0.03],
  [150, 0.045],
  [160, 0.06],
  [170, 0.08],
  [180, 0.1],
];

const toFahrenheit = (celsius: number) => (celsius * 9) / 5 + 32;

/** 0.05 is 5% slower. Past the end of the chart, where it advises against running hard, it stays at the last value. */
export function heatSlowdown(tempC: number, dewPointC: number): number {
  const heat = toFahrenheit(tempC) + toFahrenheit(dewPointC);
  const above = HEAT_SLOWDOWNS.findIndex(([threshold]) => threshold >= heat);
  if (above === 0) return 0;
  if (above === -1) return HEAT_SLOWDOWNS[HEAT_SLOWDOWNS.length - 1][1];
  const [lowHeat, lowSlowdown] = HEAT_SLOWDOWNS[above - 1];
  const [highHeat, highSlowdown] = HEAT_SLOWDOWNS[above];
  return lowSlowdown + ((heat - lowHeat) / (highHeat - lowHeat)) * (highSlowdown - lowSlowdown);
}

/** The heat's effect at a time on the race clock; an hour missing from the forecast counts as cool. */
export function forecastSlowdown(forecast: RaceForecast, window: RaceWindow): (clockSec: number) => number {
  return (clockSec) => {
    const timeMs = window.startMs + clockSec * 1000;
    const tempC = readingAt(forecast, "temperature_2m", window, timeMs);
    const dewPointC = readingAt(forecast, "dew_point_2m", window, timeMs);
    return tempC == null || dewPointC == null ? 0 : heatSlowdown(tempC, dewPointC);
  };
}
