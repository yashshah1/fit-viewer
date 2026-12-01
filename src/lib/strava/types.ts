import type { Position } from "@/lib/geo";

/**
 * Shapes shared by the Strava route handlers (server) and the pages that call them (browser).
 *
 * Routes:
 * - `GET  /api/strava/me`                               → `MeResponse`
 * - `GET  /api/strava/activities?after&before&page`     → `ActivitySummary[]` (one page of up to 200), or 401/429 `StravaApiError`
 *     `after` and `before` are epoch seconds; `page` starts at 1.
 * - `GET  /api/strava/activities/{id}`                  → `StravaActivityPayload`, or 401/404/429 `StravaApiError`
 * - `GET  /api/strava/login`                            → redirect to Strava's consent page
 * - `GET  /api/strava/callback`                         → redirect to `/strava`, or to `/?strava_error={message}`
 * - `POST /api/strava/logout`                           → 204
 */

export type MeResponse = { athlete: { firstname: string } | null };

export type StravaApiError = {
  /** `reconnect`: the session is missing, expired or revoked, so the user has to connect again. */
  error: "reconnect" | "rate-limited" | "not-found" | "upstream";
  message: string;
};

export type ActivitySummary = {
  id: number;
  name: string;
  /** Strava's `sport_type`, e.g. "Run", "TrailRun", "Ride". */
  sportType: string;
  /** ISO time in the activity's own time zone, so a 7am race reads as 7am wherever it's viewed. */
  startDateLocal: string;
  distanceM: number;
  movingSec: number;
  elapsedSec: number;
  elevationGainM: number;
  /** The athlete tagged it as a race (`workout_type` 1 for runs). */
  isRace: boolean;
  /** Null for activities without GPS, such as treadmill runs. */
  start: Position | null;
};

/** Every field is optional; an unset field doesn't filter. Distances and durations are inclusive. */
export type ActivityFilters = {
  name?: string;
  sportTypes?: string[];
  minDistanceM?: number;
  maxDistanceM?: number;
  /** Epoch seconds; the only filters Strava applies itself, so changing them refetches. */
  after?: number;
  before?: number;
  minDurationSec?: number;
  maxDurationSec?: number;
  racesOnly?: boolean;
};

export type StreamKey = keyof StravaStreams;

/** Every stream holds one value per sample, all the same length. */
export type StravaStreams = {
  /** Seconds since the activity's start. */
  time?: number[];
  distance?: number[];
  latlng?: [number, number][];
  altitude?: number[];
  heartrate?: number[];
  /** Strava reports running cadence for one foot. */
  cadence?: number[];
  watts?: number[];
  velocity_smooth?: number[];
};

export type StravaActivityPayload = {
  activity: {
    id: number;
    name: string;
    /** ISO time in UTC. */
    startDate: string;
    sportType: string;
    /** Strava's calorie estimate for the whole activity, when it has one. */
    totalKcal?: number;
  };
  /** Streams the device didn't record are absent; a manual activity has none. */
  streams: StravaStreams;
  /** Indexes into the streams, inclusive. */
  laps: { startIndex: number; endIndex: number }[];
};
