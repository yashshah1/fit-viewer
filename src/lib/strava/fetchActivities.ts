import type { ActivitySummary, StravaApiError } from "./types";

export const PAGE_SIZE = 200;
export const MAX_PAGES = 10;

export type EpochRange = { after: number; before: number };

export class ActivityListError extends Error {
  constructor(
    readonly status: number,
    readonly body: StravaApiError | null,
  ) {
    super(body?.message ?? `Loading activities failed (error ${status}). Try again in a moment.`);
  }

  get needsReconnect(): boolean {
    return this.status === 401 && this.body?.error === "reconnect";
  }
}

/** One page of the athlete's activities between two times, from the app's Strava proxy. */
export async function fetchActivityPage(range: EpochRange, page: number, signal: AbortSignal): Promise<ActivitySummary[]> {
  const response = await fetch(`/api/strava/activities?after=${range.after}&before=${range.before}&page=${page}`, { signal });
  if (!response.ok) throw new ActivityListError(response.status, await readApiError(response));
  return response.json();
}

export async function* activityPages(range: EpochRange, signal: AbortSignal) {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const activities = await fetchActivityPage(range, page, signal);
    yield activities;
    if (activities.length < PAGE_SIZE) return;
  }
}

async function readApiError(response: Response): Promise<StravaApiError | null> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === "object" && "message" in body ? (body as StravaApiError) : null;
  } catch {
    return null;
  }
}
