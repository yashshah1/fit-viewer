import { Decoder, Stream, type EventMesg } from "@garmin/fitsdk";
import type { Gait, GaitSpan, ParsedRace, TimeSpan } from "@/lib/track";
import { buildTrack, TrackParseError } from "./buildTrack";

const SEMICIRCLES_TO_DEGREES = 180 / 2 ** 31;

/** Less than this after the watch was stopped is a bumped button, not more racing. */
const MAX_STRAY_RESTART_M = 50;

/** Garmin's run/walk detection writes one split per stretch of running, walking or standing. */
const GAIT_BY_SPLIT_TYPE: Partial<Record<string, Gait>> = { rwdRun: "run", rwdWalk: "hike", rwdStand: "stand" };

export function parseFitFile(fileBytes: ArrayBuffer): ParsedRace {
  const decoder = new Decoder(Stream.fromArrayBuffer(fileBytes));
  if (!decoder.isFIT()) {
    throw new TrackParseError("This is not a .fit file.");
  }

  const { messages, errors } = decoder.read();
  if (errors.length > 0) {
    throw new TrackParseError(`Could not read .fit file: ${errors[0].message}`);
  }

  // The decoder's default options turn timestamps into Dates, so other values are skipped.
  const samples = (messages.recordMesgs ?? []).flatMap(
    (record) => {
      const { timestamp, distance, positionLat, positionLong, cadence, fractionalCadence } = record;
      if (!(timestamp instanceof Date) || distance == null) return [];
      const hasPosition = positionLat != null && positionLong != null;
      return [
        {
          timeMs: timestamp.getTime(),
          distanceM: distance,
          lat: hasPosition ? positionLat * SEMICIRCLES_TO_DEGREES : undefined,
          lon: hasPosition ? positionLong * SEMICIRCLES_TO_DEGREES : undefined,
          altitudeM: record.enhancedAltitude ?? record.altitude,
          speedMps: record.enhancedSpeed ?? record.speed,
          heartRateBpm: record.heartRate,
          powerW: record.power,
          // Garmin records running cadence per leg; double it to get steps per minute.
          cadenceSpm: cadence == null ? undefined : (cadence + (fractionalCadence ?? 0)) * 2,
          // Watches log 0 for form they couldn't measure, such as while standing; the file has millimetres.
          stepLengthM: record.stepLength ? record.stepLength / 1000 : undefined,
          groundContactMs: record.stanceTime || undefined,
        },
      ];
    },
  );
  const { track, startMs } = buildTrack(dropStrayRestart(samples, messages.eventMesgs ?? []));
  const toTimeSpan = (startTime: unknown, totalElapsedTime: number | undefined): TimeSpan | null => {
    if (!(startTime instanceof Date) || totalElapsedTime == null) return null;
    const startSec = (startTime.getTime() - startMs) / 1000;
    return { startSec, endSec: startSec + totalElapsedTime };
  };
  const laps = (messages.lapMesgs ?? []).flatMap(({ startTime, totalElapsedTime }) => {
    const span = toTimeSpan(startTime, totalElapsedTime);
    return span ? [span] : [];
  });
  const gaitSpans: GaitSpan[] = (messages.splitMesgs ?? []).flatMap(({ splitType, startTime, totalElapsedTime }) => {
    const gait = GAIT_BY_SPLIT_TYPE[String(splitType)];
    const span = toTimeSpan(startTime, totalElapsedTime);
    return gait && span ? [{ ...span, gait }] : [];
  });
  // The session and each lap repeat the same zone settings.
  const zones = (messages.timeInZoneMesgs ?? []).find((mesg) => mesg.hrZoneHighBoundary?.length);
  const totalKcal = messages.sessionMesgs?.[0]?.totalCalories;
  return {
    track,
    startMs,
    laps,
    gaitSpans,
    hrZoneBoundariesBpm: zones?.hrZoneHighBoundary ?? [],
    totalKcal: totalKcal ? totalKcal : undefined,
  };
}

type Sample = { timeMs: number; distanceM: number };

/**
 * Runners stop the watch at the finish and sometimes restart it by accident minutes later.
 * Keeping those few seconds would count the whole gap as race time.
 */
function dropStrayRestart<T extends Sample>(samples: T[], events: EventMesg[]): T[] {
  const lastSampleMs = maxOf(samples.map((sample) => sample.timeMs));
  const stopTimesMs = events.flatMap(({ event, eventType, timestamp }) =>
    event === "timer" && (eventType === "stop" || eventType === "stopAll") && timestamp instanceof Date
      ? [timestamp.getTime()]
      : [],
  );
  const lastStopMs = maxOf(stopTimesMs.filter((stopMs) => stopMs < lastSampleMs));
  if (!Number.isFinite(lastStopMs)) return samples;

  const beforeStop = samples.filter((sample) => sample.timeMs <= lastStopMs);
  if (beforeStop.length === 0) return samples;
  const distanceAtStopM = maxOf(beforeStop.map((sample) => sample.distanceM));
  const finalDistanceM = maxOf(samples.map((sample) => sample.distanceM));
  return finalDistanceM - distanceAtStopM < MAX_STRAY_RESTART_M ? beforeStop : samples;
}

/** Spreading a day-long recording into Math.max would overflow the call stack. */
function maxOf(values: number[]): number {
  return values.reduce((max, value) => Math.max(max, value), -Infinity);
}
