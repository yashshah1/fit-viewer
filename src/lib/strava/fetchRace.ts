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

export async function fetchStravaRace(activityId: number): Promise<LoadedRace> {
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

/** Ignores anything but a positive whole number, since the query string can be edited by hand. */
export function parseActivityId(param: string | null): number | null {
  const activityId = Number(param);
  return param && Number.isSafeInteger(activityId) && activityId > 0 ? activityId : null;
}
