import { Decoder, Stream } from "@garmin/fitsdk";
import type { Gait, GaitSpan, ParsedRace, TimeSpan } from "@/lib/track";
import { buildTrack, TrackParseError } from "./buildTrack";

const SEMICIRCLES_TO_DEGREES = 180 / 2 ** 31;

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
        },
      ];
    },
  );
  const { track, startMs } = buildTrack(samples);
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
  return { track, startMs, laps, gaitSpans, hrZoneBoundariesBpm: zones?.hrZoneHighBoundary ?? [] };
}
