export type SegmentId = "fastest5k" | "fastest10k" | "fastestHalf" | "firstHalf" | "secondHalf";

export type Segment = {
  id: SegmentId;
  label: string;
  startDistanceM: number;
  endDistanceM: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  paceSecPerKm: number;
};

export function makeSegment(
  id: SegmentId,
  label: string,
  span: { startDistanceM: number; endDistanceM: number; startSec: number; endSec: number },
): Segment {
  const durationSec = span.endSec - span.startSec;
  const distanceKm = (span.endDistanceM - span.startDistanceM) / 1000;
  return { id, label, ...span, durationSec, paceSecPerKm: durationSec / distanceKm };
}
