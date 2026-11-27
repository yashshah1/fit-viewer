import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { refreshSession, TokenRequestError } from "./oauth";
import { openSession, sealSession, SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS, type StravaSession } from "./session";
import type { StravaApiError } from "./types";

const API_BASE = "https://www.strava.com/api/v3";
const REFRESH_MARGIN_SEC = 5 * 60;
/** Long enough for requests the browser sent with the old cookie to land after the new one was issued. */
const REFRESH_REUSE_MS = 60_000;

const RECONNECT_MESSAGE = "Your Strava connection is missing or has expired. Connect again.";
const RATE_LIMIT_MESSAGE =
  "Strava's rate limit (100 reads per 15 minutes) was hit. Try again after the next quarter hour.";

export class StravaRequestError extends Error {
  constructor(
    readonly code: StravaApiError["error"],
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function stravaGet<T>(path: string): Promise<T> {
  const session = await currentSession();
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  if (response.ok) return response.json();
  if (response.status === 401) throw await reconnect();
  if (response.status === 429) throw new StravaRequestError("rate-limited", 429, RATE_LIMIT_MESSAGE);
  if (response.status === 404) throw new StravaRequestError("not-found", 404, "Strava couldn't find that activity.");
  throw new StravaRequestError("upstream", 502, `Strava answered with HTTP ${response.status}.`);
}

/** Runs a route's Strava calls and turns the result, or the error they threw, into its JSON response. */
export async function stravaJson<T>(load: () => Promise<T>): Promise<Response> {
  try {
    return Response.json(await load());
  } catch (error) {
    // Next stops prerendering by throwing when a route reads the request; that has to reach Next.
    unstable_rethrow(error);
    const stravaError = error instanceof StravaRequestError ? error : unexpectedError(error);
    const body: StravaApiError = { error: stravaError.code, message: stravaError.message };
    return Response.json(body, { status: stravaError.status });
  }
}

async function currentSession(): Promise<StravaSession> {
  const cookieStore = await cookies();
  const session = await openSession(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!session) throw await reconnect();
  if (session.expiresAt - Date.now() / 1000 > REFRESH_MARGIN_SEC) return session;

  const refreshed = await refreshOnce(session).catch(async (error) => {
    // Only a refused token means the user has to connect again; an outage shouldn't log them out.
    if (error instanceof TokenRequestError && error.isRejected) throw await reconnect();
    throw new StravaRequestError("upstream", 502, "Couldn't reach Strava. Try again in a moment.");
  });
  cookieStore.set(SESSION_COOKIE_NAME, await sealSession(refreshed), SESSION_COOKIE_OPTIONS);
  return refreshed;
}

/**
 * A refresh kills the old refresh token, so parallel calls holding the same cookie
 * share one refresh instead of racing and logging each other out.
 */
const refreshesByToken = new Map<string, Promise<StravaSession>>();

function refreshOnce(session: StravaSession): Promise<StravaSession> {
  const existing = refreshesByToken.get(session.refreshToken);
  if (existing) return existing;
  const refresh = refreshSession(session);
  refreshesByToken.set(session.refreshToken, refresh);
  const forget = () => setTimeout(() => refreshesByToken.delete(session.refreshToken), REFRESH_REUSE_MS);
  refresh.then(forget, forget);
  return refresh;
}

async function reconnect(): Promise<StravaRequestError> {
  (await cookies()).delete(SESSION_COOKIE_NAME);
  return new StravaRequestError("reconnect", 401, RECONNECT_MESSAGE);
}

function unexpectedError(error: unknown): StravaRequestError {
  console.error("Strava request failed", error);
  return new StravaRequestError("upstream", 502, "Couldn't reach Strava. Try again in a moment.");
}
