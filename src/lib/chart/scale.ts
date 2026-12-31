/**
 * Range covering the middle of the data, so a minute stopped at an aid station
 * doesn't squash the rest of the pace line flat.
 */
export function robustExtent(values: number[], trimFraction = 0.01): [number, number] {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (fraction: number) => sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))];
  return [at(trimFraction), at(1 - trimFraction)];
}

export function niceTicks(min: number, max: number, targetCount: number): number[] {
  const roughStep = (max - min) / Math.max(1, targetCount);
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((candidate) => candidate >= roughStep)!;
  const ticks: number[] = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max + 1e-9; tick += step) ticks.push(Number(tick.toFixed(10)));
  return ticks;
}

export type DateTick = { ms: number; label: string };

const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60, 120];
const MONTH_MS = (365.25 / 12) * 24 * 60 * 60 * 1000;

/** Ticks on the first of a month, or of a year once they're a year or more apart. */
export function dateTicks(minMs: number, maxMs: number, targetCount: number): DateTick[] {
  const roughMonths = (maxMs - minMs) / MONTH_MS / Math.max(1, targetCount);
  // A little closer together than asked beats jumping to a step more than twice as wide.
  const step = MONTH_STEPS.find((candidate) => candidate >= roughMonths * 0.8) ?? MONTH_STEPS[MONTH_STEPS.length - 1];
  const first = new Date(minMs);
  const firstMonth = Math.ceil((first.getFullYear() * 12 + first.getMonth()) / step) * step;
  const ticks: DateTick[] = [];
  for (let month = firstMonth; ; month += step) {
    const date = new Date(Math.floor(month / 12), month % 12, 1);
    if (date.getTime() > maxMs) return ticks;
    const label = step >= 12 ? String(date.getFullYear()) : date.toLocaleDateString(undefined, { month: "short", year: "numeric" });
    if (date.getTime() >= minMs) ticks.push({ ms: date.getTime(), label });
  }
}

/** Ticks for pace and clock axes, stepped in whole seconds a runner would read off a watch. */
export function durationTicks(minSec: number, maxSec: number, targetCount: number): number[] {
  const roughStep = (maxSec - minSec) / Math.max(1, targetCount);
  const step = [5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800, 3600].find((candidate) => candidate >= roughStep) ?? 7200;
  const ticks: number[] = [];
  for (let tick = Math.ceil(minSec / step) * step; tick <= maxSec; tick += step) ticks.push(tick);
  return ticks;
}
