import type { NextRequest } from "next/server";
import { openSession, SESSION_COOKIE_NAME } from "@/lib/strava/session";
import type { MeResponse } from "@/lib/strava/types";

export async function GET(request: NextRequest) {
  const session = await openSession(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const body: MeResponse = { athlete: session ? { firstname: session.athlete.firstname } : null };
  return Response.json(body);
}
