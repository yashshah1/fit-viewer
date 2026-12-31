import type { LoadedRace } from "@/lib/loadedRace";
import { TrackParseError } from "@/lib/parse/buildTrack";
import { parseStravaActivity } from "@/lib/parse/parseStravaActivity";
import type { StravaActivityPayload, StravaApiError } from "./types";

/** `needsReconnect`: Strava refused the session, so the fix is to connect again. */
export type LoadError = { message: string; needsReconnect?: boolean };

class StravaLoadError extends Error {
  constructor(
    message: string,
    readonly needsReconnect: boolean,
  ) {
    super(message);
  }
}

/** Each activity costs three of Strava's 100 reads per 15 minutes, so it's read once for as long as the page is open. */
const racesById = new Map<number, Promise<LoadedRace>>();

export function fetchStravaRace(activityId: number): Promise<LoadedRace> {
  const known = racesById.get(activityId);
  if (known) return known;
  const loading = readStravaRace(activityId);
  racesById.set(activityId, loading);
  // A failure may pass, such as a rate limit, so asking again tries again.
  loading.catch(() => racesById.delete(activityId));
  return loading;
}

async function readStravaRace(activityId: number): Promise<LoadedRace> {
  const response = await fetch(`/api/strava/activities/${activityId}`);
  if (!response.ok) {
    const apiError = (await response.json().catch(() => null)) as StravaApiError | null;
    throw new StravaLoadError(apiError?.message ?? "Could not load this activity from Strava.", apiError?.error === "reconnect");
  }
  const payload = (await response.json()) as StravaActivityPayload;
  return { ...parseStravaActivity(payload), name: payload.activity.name, stravaActivityId: activityId };
}

export function stravaLoadError(error: unknown): LoadError {
  if (error instanceof StravaLoadError) return { message: error.message, needsReconnect: error.needsReconnect };
  if (error instanceof TrackParseError) return { message: error.message };
  return { message: "Could not load this activity from Strava." };
}

/** A comma-separated list such as "12,34", leaving out repeats and anything that isn't an id. */
export function parseActivityIds(param: string | null): number[] {
  const ids = (param ?? "").split(",").map(parseActivityId);
  return [...new Set(ids.filter((id) => id != null))];
}

/** Ignores anything but a positive whole number, since the query string can be edited by hand. */
export function parseActivityId(param: string | null): number | null {
  const activityId = Number(param);
  return param && Number.isSafeInteger(activityId) && activityId > 0 ? activityId : null;
}
