import type { NextRequest } from "next/server";
import { stravaGet, stravaJson } from "@/lib/strava/api";
import type { ActivitySummary } from "@/lib/strava/types";

const PASSED_THROUGH_PARAMS = ["after", "before", "page"];

type StravaSummaryActivity = {
  id: number;
  name: string;
  sport_type: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  workout_type?: number | null;
  /** Empty when the activity has no GPS. */
  start_latlng?: [number, number] | [] | null;
};

export function GET(request: NextRequest) {
  return stravaJson(async () => {
    const query = activitiesQuery(request.nextUrl.searchParams);
    const activities = await stravaGet<StravaSummaryActivity[]>(`/athlete/activities?${query}`);
    return activities.map(toActivitySummary);
  });
}

function activitiesQuery(requestParams: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams({ per_page: "200" });
  for (const name of PASSED_THROUGH_PARAMS) {
    const value = requestParams.get(name);
    if (value && /^\d+$/.test(value)) query.set(name, value);
  }
  return query;
}

function toActivitySummary(activity: StravaSummaryActivity): ActivitySummary {
  return {
    id: activity.id,
    name: activity.name,
    sportType: activity.sport_type,
    startDateLocal: activity.start_date_local,
    distanceM: activity.distance,
    movingSec: activity.moving_time,
    elapsedSec: activity.elapsed_time,
    elevationGainM: activity.total_elevation_gain,
    isRace: activity.workout_type === 1,
    start: activity.start_latlng?.length === 2 ? { lat: activity.start_latlng[0], lon: activity.start_latlng[1] } : null,
  };
}
