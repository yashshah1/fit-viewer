import { NextResponse, type NextRequest } from "next/server";
import { revokeToken } from "@/lib/strava/oauth";
import { openSession, SESSION_COOKIE_NAME } from "@/lib/strava/session";

export async function POST(request: NextRequest) {
  const session = await openSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  // The access token may have expired, but the refresh token stays valid and revoking it revokes both.
  // Logging out locally matters more than telling Strava, so a failed revoke is ignored.
  if (session) await revokeToken(session.refreshToken).catch(() => undefined);

  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
