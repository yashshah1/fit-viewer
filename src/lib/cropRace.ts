import type { DistanceRange } from "@/lib/analysis/selection";
import type { ParsedRace, TimeSpan, TrackPoint } from "@/lib/track";

/**
 * The stretch of a race between two of its distances, as if the watch had only recorded that part:
 * distance and time start again from zero, the clock start moves to the crop's first sample, and laps
 * and gait spans are trimmed to it. Works for any parsed race, FIT, GPX or Strava.
 */
export function cropRace<Race extends ParsedRace>(race: Race, range: DistanceRange): Race {
  const track = croppedTrack(race.track, range);
  if (track.length === 0) return { ...race, track, laps: [], gaitSpans: [] };
  const offsetSec = race.track.find((point) => point.distanceM >= range.startDistanceM)!.elapsedSec;
  const durationSec = track[track.length - 1].elapsedSec;
  return {
    ...race,
    track,
    startMs: race.startMs + offsetSec * 1000,
    laps: shiftSpans(race.laps, offsetSec, durationSec),
    gaitSpans: shiftSpans(race.gaitSpans, offsetSec, durationSec),
  };
}

/** The samples between two distances, with distance and time counted from the first of them. */
export function croppedTrack<Point extends TrackPoint>(track: Point[], { startDistanceM, endDistanceM }: DistanceRange): Point[] {
  const inside = track.filter((point) => point.distanceM >= startDistanceM && point.distanceM <= endDistanceM);
  if (inside.length === 0) return inside;
  const first = inside[0];
  return inside.map((point) => ({ ...point, elapsedSec: point.elapsedSec - first.elapsedSec, distanceM: point.distanceM - first.distanceM }));
}

function shiftSpans<Span extends TimeSpan>(spans: Span[], offsetSec: number, durationSec: number): Span[] {
  return spans.flatMap((span) => {
    const startSec = Math.max(0, span.startSec - offsetSec);
    const endSec = Math.min(durationSec, span.endSec - offsetSec);
    return endSec > startSec ? [{ ...span, startSec, endSec }] : [];
  });
}
