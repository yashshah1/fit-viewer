import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, REQUIRED_SCOPE, STATE_COOKIE_NAME } from "@/lib/strava/oauth";
import { sealSession, SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS } from "@/lib/strava/session";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rejection = rejectionMessage(params, request.cookies.get(STATE_COOKIE_NAME)?.value);
  if (rejection) return redirectFromCallback(request, errorPath(rejection));

  const session = await exchangeCode(params.get("code") ?? "").catch(() => null);
  if (!session) return redirectFromCallback(request, errorPath("Strava sign-in failed. Try again."));

  const response = redirectFromCallback(request, "/strava");
  response.cookies.set(SESSION_COOKIE_NAME, await sealSession(session), SESSION_COOKIE_OPTIONS);
  return response;
}

function rejectionMessage(params: URLSearchParams, expectedState: string | undefined): string | null {
  if (params.get("error") === "access_denied") return "Strava access was declined.";
  // The state cookie proves this callback finishes a sign-in this browser started.
  if (!expectedState || params.get("state") !== expectedState) return "The Strava sign-in expired. Try again.";
  if (!params.get("scope")?.split(",").includes(REQUIRED_SCOPE)) {
    return "Allow access to all your activities so private races can be loaded.";
  }
  if (!params.get("code")) return "Strava sign-in failed. Try again.";
  return null;
}

function errorPath(message: string): string {
  return `/?strava_error=${encodeURIComponent(message)}`;
}

function redirectFromCallback(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url));
  response.cookies.delete(STATE_COOKIE_NAME);
  return response;
}
