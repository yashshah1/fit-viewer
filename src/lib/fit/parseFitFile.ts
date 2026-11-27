import { Decoder, Stream } from "@garmin/fitsdk";
import type { TrackPoint } from "@/lib/track";

const SEMICIRCLES_TO_DEGREES = 180 / 2 ** 31;

export class FitParseError extends Error {}

export function parseFitFile(fileBytes: ArrayBuffer): TrackPoint[] {
  const decoder = new Decoder(Stream.fromArrayBuffer(fileBytes));
  if (!decoder.isFIT()) {
    throw new FitParseError("This is not a .fit file.");
  }

  const { messages, errors } = decoder.read();
  if (errors.length > 0) {
    throw new FitParseError(`Could not read .fit file: ${errors[0].message}`);
  }

  // The decoder's default options turn timestamps into Dates, so other values are skipped.
  const timedRecords = (messages.recordMesgs ?? [])
    .flatMap(({ timestamp, distance, positionLat, positionLong }) =>
      timestamp instanceof Date && distance != null
        ? [{ timeMs: timestamp.getTime(), distance, positionLat, positionLong }]
        : [],
    )
    .sort((a, b) => a.timeMs - b.timeMs);
  if (timedRecords.length < 2) {
    throw new FitParseError("The file has no distance samples to analyze.");
  }

  const startMs = timedRecords[0].timeMs;
  let maxDistanceM = 0;
  return timedRecords.map(({ timeMs, distance, positionLat, positionLong }) => {
    // GPS correction occasionally reports a slightly shorter distance than the
    // previous sample; holding the high-water mark keeps distance-to-time lookups unambiguous.
    maxDistanceM = Math.max(maxDistanceM, distance);
    const hasPosition = positionLat != null && positionLong != null;
    return {
      elapsedSec: (timeMs - startMs) / 1000,
      distanceM: maxDistanceM,
      lat: hasPosition ? positionLat * SEMICIRCLES_TO_DEGREES : undefined,
      lon: hasPosition ? positionLong * SEMICIRCLES_TO_DEGREES : undefined,
    };
  });
}
