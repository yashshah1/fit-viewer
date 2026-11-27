import { NextResponse, type NextRequest } from "next/server";
import { authorizeUrl, STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS } from "@/lib/strava/oauth";

export function GET(request: NextRequest) {
  const state = crypto.randomUUID();
  const response = NextResponse.redirect(authorizeUrl(request.nextUrl.origin, state));
  response.cookies.set(STATE_COOKIE_NAME, state, STATE_COOKIE_OPTIONS);
  return response;
}
