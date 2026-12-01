import type { NextRequest } from "next/server";
import { stravaGet, stravaJson, StravaRequestError } from "@/lib/strava/api";
import type { StravaActivityPayload, StravaStreams, StreamKey } from "@/lib/strava/types";

const STREAM_KEYS: StreamKey[] = [
  "time",
  "distance",
  "latlng",
  "altitude",
  "heartrate",
  "cadence",
  "watts",
  "velocity_smooth",
];

type StravaDetailedActivity = { id: number; name: string; start_date: string; sport_type: string; calories?: unknown };
type StravaStreamSet = Partial<Record<StreamKey, { data: unknown[] }>>;
type StravaLap = { start_index: number; end_index: number };

export function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return stravaJson(async (): Promise<StravaActivityPayload> => {
    const { id } = await params;
    if (!/^\d+$/.test(id)) throw new StravaRequestError("not-found", 404, "That isn't a Strava activity id.");

    const [activity, streamSet, laps] = await Promise.all([
      stravaGet<StravaDetailedActivity>(`/activities/${id}`),
      emptyIfNotFound(stravaGet<StravaStreamSet>(`/activities/${id}/streams?${streamsQuery()}`), {}),
      emptyIfNotFound(stravaGet<StravaLap[]>(`/activities/${id}/laps`), []),
    ]);
    return {
      activity: {
        id: activity.id,
        name: activity.name,
        startDate: activity.start_date,
        sportType: activity.sport_type,
        totalKcal: positiveNumber(activity.calories),
      },
      streams: toStreams(streamSet),
      laps: (laps ?? []).map((lap) => ({ startIndex: lap.start_index, endIndex: lap.end_index })),
    };
  });
}

/** Strava reports 0 calories when it has no estimate, and the field is absent on some activities. */
function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function streamsQuery(): string {
  return new URLSearchParams({ keys: STREAM_KEYS.join(","), key_by_type: "true" }).toString();
}

/** A manual activity has no streams or laps, and Strava may answer those calls with 404. */
async function emptyIfNotFound<T>(request: Promise<T>, empty: T): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof StravaRequestError && error.code === "not-found") return empty;
    throw error;
  }
}

function toStreams(streamSet: StravaStreamSet | null): StravaStreams {
  // A manual activity's streams call can answer with nothing, or an empty array instead of a keyed object.
  if (!streamSet || Array.isArray(streamSet)) return {};
  const streams: Record<string, unknown[]> = {};
  for (const key of STREAM_KEYS) {
    const data = streamSet[key]?.data;
    if (Array.isArray(data)) streams[key] = data;
  }
  return streams as StravaStreams;
}
