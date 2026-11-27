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

/** Ticks for pace axes, stepped in whole seconds a runner would read off a watch. */
export function paceTicks(minSecPerKm: number, maxSecPerKm: number, targetCount: number): number[] {
  const roughStep = (maxSecPerKm - minSecPerKm) / Math.max(1, targetCount);
  const step = [5, 10, 15, 20, 30, 60, 120, 300].find((candidate) => candidate >= roughStep) ?? 600;
  const ticks: number[] = [];
  for (let tick = Math.ceil(minSecPerKm / step) * step; tick <= maxSecPerKm; tick += step) ticks.push(tick);
  return ticks;
}
