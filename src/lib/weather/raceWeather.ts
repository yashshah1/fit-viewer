import { trimStationaryEnds } from "@/lib/analysis/analyzeRace";
import type { Position } from "@/lib/geo";
import { mean } from "@/lib/mean";
import type { TrackPoint } from "@/lib/track";

const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
const HOURLY_FIELDS = ["temperature_2m", "dew_point_2m", "wind_speed_10m", "wind_direction_10m", "precipitation"] as const;
/** About 1 km: the weather model's grid is 9 km or coarser, so sending more precision adds nothing. */
const COORDINATE_DECIMALS = 2;
const SAMPLE_STEP_MS = 10 * 60 * 1000;
const HOUR_SEC = 3600;
/** Below this share of its average speed the wind's average direction says little, e.g. a wind that swung round. */
const MIN_WIND_STEADINESS = 0.5;

/** When the race ran and where it started and finished; the weather is looked up at both ends. */
export type RaceWindow = { startMs: number; finishMs: number; start: Position; finish: Position };

export type RaceConditions = {
  startTempC: number;
  finishTempC: number;
  /** Averaged over the race. */
  dewPointC: number;
  /** Average speed 10 m above the ground, where the model measures it. */
  windMps: number;
  /** The compass bearing the wind blew from; null when it shifted too much to name one. */
  windFromDeg: number | null;
  /** Total over the race. */
  precipitationMm: number;
};

type HourlyField = (typeof HOURLY_FIELDS)[number];

/** One location's hourly values; with several locations Open-Meteo answers with a list of these. */
export type OpenMeteoLocation = {
  hourly: { time: number[] } & Record<HourlyField, (number | null)[]>;
};

/** Null for a race without GPS, which can't be placed. */
export function raceWindow(track: TrackPoint[], startMs: number): RaceWindow | null {
  const running = trimStationaryEnds(track);
  const located = running.filter((point) => point.lat != null && point.lon != null);
  if (located.length === 0) return null;
  const first = located[0];
  const last = located[located.length - 1];
  return {
    startMs: startMs + running[0].elapsedSec * 1000,
    finishMs: startMs + running[running.length - 1].elapsedSec * 1000,
    start: { lat: first.lat!, lon: first.lon! },
    finish: { lat: last.lat!, lon: last.lon! },
  };
}

export function openMeteoUrl({ startMs, finishMs, start, finish }: RaceWindow): string {
  const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return `${ARCHIVE_URL}?${hourlyParams(start, finish, utcDate(startMs), utcDate(finishMs))}`;
}

/** Asks for the start and the finish as two locations, since a point-to-point race can end in different weather. */
export function hourlyParams(start: Position, finish: Position, startDate: string, endDate: string): URLSearchParams {
  const coordinate = (value: number) => value.toFixed(COORDINATE_DECIMALS);
  return new URLSearchParams({
    latitude: `${coordinate(start.lat)},${coordinate(finish.lat)}`,
    longitude: `${coordinate(start.lon)},${coordinate(finish.lon)}`,
    start_date: startDate,
    end_date: endDate,
    hourly: HOURLY_FIELDS.join(","),
    timeformat: "unixtime",
    wind_speed_unit: "ms",
  });
}

export function isOpenMeteoResponse(body: unknown): body is [OpenMeteoLocation, OpenMeteoLocation] {
  return (
    Array.isArray(body) &&
    body.length === 2 &&
    body.every((location) => {
      const hourly = location?.hourly;
      return Array.isArray(hourly?.time) && HOURLY_FIELDS.every((field) => Array.isArray(hourly[field]));
    })
  );
}

/** Null when the archive has a gap during the race, e.g. a race that finished minutes ago. */
export async function fetchRaceConditions(window: RaceWindow): Promise<RaceConditions | null> {
  const response = await fetch(openMeteoUrl(window));
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok || !isOpenMeteoResponse(body)) throw new Error("Open-Meteo did not return the race's weather.");
  return summarizeConditions(body, window);
}

/**
 * Weather changes along the course as well as through the morning, so each moment of the race blends the
 * start's and finish's weather by how far through the race it is. Null when any hour the race needs is missing.
 */
export function summarizeConditions(
  [startLocation, finishLocation]: [OpenMeteoLocation, OpenMeteoLocation],
  window: RaceWindow,
): RaceConditions | null {
  const sampleTimesMs: number[] = [];
  for (let timeMs = window.startMs; timeMs < window.finishMs; timeMs += SAMPLE_STEP_MS) sampleTimesMs.push(timeMs);
  sampleTimesMs.push(window.finishMs);

  const startWind = windComponents(startLocation);
  const finishWind = windComponents(finishLocation);
  const averageOverRace = (startSeries: Series, finishSeries: Series): number | null => {
    const values = sampleTimesMs.map((timeMs) => blendedAt(startSeries, finishSeries, window, timeMs));
    return values.every((value) => value != null) ? mean(values)! : null;
  };

  const startTempC = valueAt(series(startLocation, "temperature_2m"), window.startMs);
  const finishTempC = valueAt(series(finishLocation, "temperature_2m"), window.finishMs);
  const dewPointC = averageOverRace(series(startLocation, "dew_point_2m"), series(finishLocation, "dew_point_2m"));
  const windMps = averageOverRace(series(startLocation, "wind_speed_10m"), series(finishLocation, "wind_speed_10m"));
  const towardEastMps = averageOverRace(startWind.towardEast, finishWind.towardEast);
  const towardNorthMps = averageOverRace(startWind.towardNorth, finishWind.towardNorth);
  const startRainMm = rainDuring(startLocation, window);
  const finishRainMm = rainDuring(finishLocation, window);
  if (
    startTempC == null ||
    finishTempC == null ||
    dewPointC == null ||
    windMps == null ||
    towardEastMps == null ||
    towardNorthMps == null ||
    startRainMm == null ||
    finishRainMm == null
  ) {
    return null;
  }

  const isSteady = windMps > 0 && Math.hypot(towardEastMps, towardNorthMps) / windMps >= MIN_WIND_STEADINESS;
  // The wind blows from the opposite direction to where it's heading.
  const windFromDeg = isSteady ? (toDegrees(Math.atan2(-towardEastMps, -towardNorthMps)) + 360) % 360 : null;
  return {
    startTempC,
    finishTempC,
    dewPointC,
    windMps,
    windFromDeg,
    precipitationMm: (startRainMm + finishRainMm) / 2,
  };
}

function blendedAt(startSeries: Series, finishSeries: Series, { startMs, finishMs }: RaceWindow, timeMs: number): number | null {
  const progress = finishMs > startMs ? (timeMs - startMs) / (finishMs - startMs) : 0;
  const atStart = valueAt(startSeries, timeMs);
  const atFinish = valueAt(finishSeries, timeMs);
  return atStart == null || atFinish == null ? null : atStart * (1 - progress) + atFinish * progress;
}

/** One reading at a moment of the race, part-way between the start's weather and the finish's. */
export function readingAt(
  [start, finish]: [OpenMeteoLocation, OpenMeteoLocation],
  field: "temperature_2m" | "dew_point_2m",
  window: RaceWindow,
  timeMs: number,
): number | null {
  return blendedAt(series(start, field), series(finish, field), window, timeMs);
}

type Series = { timeSec: number[]; values: (number | null)[] };

function series(location: OpenMeteoLocation, field: HourlyField): Series {
  return { timeSec: location.hourly.time, values: location.hourly[field] };
}

/** Directions can't be averaged as angles (350° and 10° would average to 180°), so the wind is split into east and north parts. */
function windComponents(location: OpenMeteoLocation): { towardEast: Series; towardNorth: Series } {
  const { time, wind_speed_10m: speeds, wind_direction_10m: fromDegrees } = location.hourly;
  const component = (part: (radians: number) => number) =>
    speeds.map((speed, index) => {
      const fromDeg = fromDegrees[index];
      return speed == null || fromDeg == null ? null : -speed * part(toRadians(fromDeg));
    });
  return { towardEast: { timeSec: time, values: component(Math.sin) }, towardNorth: { timeSec: time, values: component(Math.cos) } };
}

/** Hourly values are snapshots on the hour, so a moment between two hours is read off the line joining them. */
function valueAt({ timeSec, values }: Series, timeMs: number): number | null {
  const sec = timeMs / 1000;
  const after = timeSec.findIndex((hourSec) => hourSec >= sec);
  if (after === -1) return null;
  if (timeSec[after] === sec) return values[after];
  if (after === 0) return null;
  const before = values[after - 1];
  const next = values[after];
  if (before == null || next == null) return null;
  const fraction = (sec - timeSec[after - 1]) / (timeSec[after] - timeSec[after - 1]);
  return before + (next - before) * fraction;
}

/** Each hour's precipitation fell during the hour before its timestamp; a partly overlapping hour counts in proportion. */
function rainDuring(location: OpenMeteoLocation, { startMs, finishMs }: RaceWindow): number | null {
  let totalMm = 0;
  for (const [index, hourEndSec] of location.hourly.time.entries()) {
    const overlapSec = Math.min(hourEndSec, finishMs / 1000) - Math.max(hourEndSec - HOUR_SEC, startMs / 1000);
    if (overlapSec <= 0) continue;
    const amountMm = location.hourly.precipitation[index];
    if (amountMm == null) return null;
    totalMm += (amountMm * overlapSec) / HOUR_SEC;
  }
  return totalMm;
}

const COMPASS_POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function compassPoint(degrees: number): string {
  return COMPASS_POINTS[Math.round(((degrees % 360) + 360) % 360 / 45) % COMPASS_POINTS.length];
}

/** The short form shown beside the race's stats, and the details behind it. */
export type ConditionsDescription = {
  temperature: string;
  windSpeed: string;
  /** The bearing the wind blew toward, for an arrow; null when calm or shifting. */
  windTowardDeg: number | null;
  isRainy: boolean;
  details: { label: string; value: string }[];
};

/** Whole degrees and metres per second: the model's 9 km grid can't support more precision. */
export function describeConditions(conditions: RaceConditions): ConditionsDescription {
  const startTemp = Math.round(conditions.startTempC);
  const finishTemp = Math.round(conditions.finishTempC);
  const coolest = Math.min(startTemp, finishTemp);
  const warmest = Math.max(startTemp, finishTemp);
  const windMps = Math.round(conditions.windMps);
  const isCalm = windMps === 0;
  const isRainy = conditions.precipitationMm >= 0.1;
  const windDetail = isCalm
    ? "Calm"
    : conditions.windFromDeg == null
      ? `${windMps} m/s, shifting direction`
      : `${windMps} m/s from the ${compassPoint(conditions.windFromDeg)}`;
  return {
    temperature: coolest === warmest ? `${coolest} °C` : `${coolest}–${warmest} °C`,
    windSpeed: isCalm ? "calm" : `${windMps} m/s`,
    windTowardDeg: isCalm || conditions.windFromDeg == null ? null : (conditions.windFromDeg + 180) % 360,
    isRainy,
    details: [
      { label: "Start", value: `${startTemp} °C` },
      { label: "Finish", value: `${finishTemp} °C` },
      { label: "Dew point", value: `${Math.round(conditions.dewPointC)} °C` },
      { label: "Wind", value: windDetail },
      { label: "Rain", value: isRainy ? `${conditions.precipitationMm.toFixed(1)} mm` : "None" },
    ],
  };
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;
