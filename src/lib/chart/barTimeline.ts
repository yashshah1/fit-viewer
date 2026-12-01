import type { Span } from "@/lib/analysis/segment";

/**
 * Clock time at a distance, read off bars that cover the race end to end. A beer in a beer mile
 * covers no distance, so the distance where it was drunk has two times: `start` gives the moment
 * the runner left it, which is where a range starting there begins, and `end` the moment they reached it.
 */
export function timeAtBarDistance(bars: Span[], distanceM: number, edge: "start" | "end"): number {
  const covering = bars.filter(
    (bar) => bar.endDistanceM > bar.startDistanceM && distanceM >= bar.startDistanceM && distanceM <= bar.endDistanceM,
  );
  const bar = edge === "start" ? covering.at(-1) : covering[0];
  if (!bar) return distanceM <= bars[0].startDistanceM ? bars[0].startSec : bars[bars.length - 1].endSec;
  const share = (distanceM - bar.startDistanceM) / (bar.endDistanceM - bar.startDistanceM);
  return bar.startSec + share * (bar.endSec - bar.startSec);
}

/** Distance at a clock time, read off bars that cover the race end to end. */
export function distanceAtBarTime(bars: Span[], elapsedSec: number): number {
  const bar = bars.find((candidate) => elapsedSec >= candidate.startSec && elapsedSec <= candidate.endSec);
  if (!bar) return elapsedSec <= bars[0].startSec ? bars[0].startDistanceM : bars[bars.length - 1].endDistanceM;
  const share = (elapsedSec - bar.startSec) / (bar.endSec - bar.startSec);
  return bar.startDistanceM + share * (bar.endDistanceM - bar.startDistanceM);
}
