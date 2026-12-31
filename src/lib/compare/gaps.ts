import type { Segment } from "@/lib/analysis/segment";
import { aheadAt, comparisonTimeForSpan, type Comparison } from "./comparison";

/** Whether a row's gap is what was won or lost over that row alone, or everything since the start. */
export type GapBy = "split" | "running";

/** How many seconds longer than the open race the other took; negative when it was faster, null where it has no data. */
export function gapSec(comparison: Comparison, segment: Segment, gapBy: GapBy): number | null {
  if (gapBy === "running") return aheadAt(comparison, segment.endDistanceM, segment.endSec);
  // A stretch with no distance, such as a beer, can't be timed off the course.
  if (segment.endDistanceM <= segment.startDistanceM) return null;
  const otherSec = comparisonTimeForSpan(comparison, segment.startDistanceM, segment.endDistanceM);
  return otherSec == null ? null : otherSec - segment.durationSec;
}

/** The faintest tint a gap gets, so even a small one shows which way it went. */
const MIN_TINT_PERCENT = 6;
const MAX_TINT_PERCENT = 42;

/**
 * How strongly to colour a gap, up to the biggest one in the table; 0 for a gap that rounds to nothing. The square
 * root keeps close races' gaps visible beside one that finished far behind.
 */
export function gapTintPercent(sec: number, biggestSec: number): number {
  if (Math.round(sec) === 0) return 0;
  const share = Math.sqrt(Math.min(1, Math.abs(sec) / Math.max(1, biggestSec)));
  return Math.round(MIN_TINT_PERCENT + share * (MAX_TINT_PERCENT - MIN_TINT_PERCENT));
}
