import type { DistanceRange } from "@/lib/analysis/selection";

/** Zooming stops here; closer than this the chart has too few samples to read. */
export const MIN_ZOOM_SPAN_M = 100;

/** Each zoom step, a key press or toolbar click, scales the visible stretch by this much. */
export const ZOOM_STEP = 0.5;

const spanOf = (range: DistanceRange) => range.endDistanceM - range.startDistanceM;

/**
 * The range after scaling the view by `factor` (below 1 zooms in, above 1 out), keeping `anchorM`
 * at the same place on screen so the point under the cursor stays put. Returns null once the
 * view covers the whole `full` range, meaning not zoomed.
 */
export function zoomedRange(current: DistanceRange | null, full: DistanceRange, factor: number, anchorM: number): DistanceRange | null {
  const view = current ?? full;
  const fullSpan = spanOf(full);
  const newSpan = Math.min(fullSpan, Math.max(MIN_ZOOM_SPAN_M, spanOf(view) * factor));
  if (newSpan >= fullSpan) return null;

  const anchorFraction = Math.min(1, Math.max(0, (anchorM - view.startDistanceM) / spanOf(view)));
  return shiftedInto(anchorM - anchorFraction * newSpan, newSpan, full);
}

/** The zoomed view moved by `deltaM` along the course, stopping at either end. Not zoomed stays that way. */
export function pannedRange(current: DistanceRange | null, full: DistanceRange, deltaM: number): DistanceRange | null {
  if (!current) return null;
  return shiftedInto(current.startDistanceM + deltaM, spanOf(current), full);
}

function shiftedInto(startM: number, span: number, full: DistanceRange): DistanceRange {
  const clampedStartM = Math.min(full.endDistanceM - span, Math.max(full.startDistanceM, startM));
  return { startDistanceM: clampedStartM, endDistanceM: clampedStartM + span };
}
