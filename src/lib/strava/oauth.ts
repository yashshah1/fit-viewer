import { cookieOptions, type StravaSession } from "./session";

const AUTHORIZE_URL = "https://www.strava.com/oauth/authorize";
const TOKEN_URL = "https://www.strava.com/api/v3/oauth/token";
const REVOKE_URL = "https://www.strava.com/oauth/revoke";

/** Private races are common, so plain `activity:read` would hide some of them. */
export const REQUIRED_SCOPE = "activity:read_all";

export const STATE_COOKIE_NAME = "strava_oauth_state";
export const STATE_COOKIE_OPTIONS = cookieOptions(10 * 60);

export class TokenRequestError extends Error {
  constructor(readonly status: number) {
    super(`Strava token request failed with HTTP ${status}.`);
  }

  /** Strava answers 400 or 401 when the refresh token was revoked or replaced; anything else may be temporary. */
  get isRejected(): boolean {
    return this.status === 400 || this.status === 401;
  }
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  /** Only the code exchange includes the athlete; a refresh omits it. */
  athlete?: { id: number; firstname: string };
};

export function authorizeUrl(origin: string, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: clientCredentials().clientId,
    redirect_uri: `${origin}/api/strava/callback`,
    response_type: "code",
    approval_prompt: "auto",
    scope: REQUIRED_SCOPE,
    state,
  }).toString();
  return url.toString();
}

export async function exchangeCode(code: string): Promise<StravaSession> {
  const token = await requestToken({ grant_type: "authorization_code", code });
  if (!token.athlete) throw new Error("Strava's token response had no athlete.");
  return toSession(token, { id: token.athlete.id, firstname: token.athlete.firstname });
}

/** Strava rotates the refresh token and kills the old one at once, so the caller must store the returned session. */
export async function refreshSession(session: StravaSession): Promise<StravaSession> {
  const token = await requestToken({ grant_type: "refresh_token", refresh_token: session.refreshToken });
  return toSession(token, session.athlete);
}

export async function revokeToken(token: string): Promise<void> {
  const { clientId, clientSecret } = clientCredentials();
  const response = await fetch(REVOKE_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}` },
    body: new URLSearchParams({ token }),
  });
  if (!response.ok) throw new Error(`Strava token revoke failed with HTTP ${response.status}.`);
}

async function requestToken(grant: Record<string, string>): Promise<TokenResponse> {
  const { clientId, clientSecret } = clientCredentials();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...grant }),
  });
  if (!response.ok) throw new TokenRequestError(response.status);
  return response.json();
}

function toSession(token: TokenResponse, athlete: StravaSession["athlete"]): StravaSession {
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: token.expires_at,
    athlete,
  };
}

function clientCredentials() {
  const clientId = process.env.STRAVA_CLIENT_ID;
  const clientSecret = process.env.STRAVA_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET must be set.");
  return { clientId, clientSecret };
}
