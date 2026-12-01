import type { StravaActivityPayload } from "@/lib/strava/types";
import type { ParsedRace, TimeSpan } from "@/lib/track";
import { buildTrack, TrackParseError, type TimedSample } from "./buildTrack";

/** Strava counts one foot's steps for these, so their cadence is doubled to steps per minute. */
const RUNNING_SPORT_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);

export function parseStravaActivity({ activity, streams, laps }: StravaActivityPayload): ParsedRace {
  const { time, distance, latlng, altitude, heartrate, cadence, watts, velocity_smooth } = streams;
  if (!time?.length || !distance?.length) {
    throw new TrackParseError("This activity has no recorded track.");
  }

  const activityStartMs = Date.parse(activity.startDate);
  const cadenceFactor = RUNNING_SPORT_TYPES.has(activity.sportType) ? 2 : 1;
  // The payload is JSON from Strava, so a stream typed as numbers may still hold a null;
  // blank that field (or drop the sample) rather than let NaN into the track.
  const samples: TimedSample[] = time.flatMap((sec, i) => {
    const distanceM = distance[i];
    if (sec == null || distanceM == null) return [];
    const position = latlng?.[i];
    const cadenceValue = cadence?.[i];
    return [
      {
        timeMs: activityStartMs + sec * 1000,
        distanceM,
        lat: position?.[0] ?? undefined,
        lon: position?.[1] ?? undefined,
        altitudeM: altitude?.[i] ?? undefined,
        heartRateBpm: heartrate?.[i] ?? undefined,
        powerW: watts?.[i] ?? undefined,
        speedMps: velocity_smooth?.[i] ?? undefined,
        cadenceSpm: cadenceValue == null ? undefined : cadenceValue * cadenceFactor,
      },
    ];
  });

  const { track, startMs } = buildTrack(samples);
  // elapsedSec counts from the first kept sample, which need not be time 0.
  const firstSampleSec = (startMs - activityStartMs) / 1000;
  const lapSpans = laps.flatMap(({ startIndex, endIndex }) => {
    const span = lapSpan(time, startIndex, endIndex, firstSampleSec);
    return span ? [span] : [];
  });
  return { track, startMs, laps: lapSpans, gaitSpans: [], hrZoneBoundariesBpm: [], totalKcal: activity.totalKcal };
}

function lapSpan(time: number[], startIndex: number, endIndex: number, firstSampleSec: number): TimeSpan | null {
  const clampIndex = (index: number) => Math.min(Math.max(index, 0), time.length - 1);
  const startSec = time[clampIndex(startIndex)];
  const endSec = time[clampIndex(endIndex)];
  if (startSec == null || endSec == null) return null;
  return { startSec: startSec - firstSampleSec, endSec: endSec - firstSampleSec };
}
