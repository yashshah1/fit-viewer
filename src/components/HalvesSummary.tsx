import type { Halves } from "@/lib/analysis/halves";
import type { LapSpread } from "@/lib/analysis/lapSpread";
import { formatDuration } from "@/lib/format";

export function HalvesSummary({ halves }: { halves: Halves }) {
  const isNegativeSplit = halves.diffSec < 0;
  return (
    <p className={`mt-3 text-sm font-medium ${isNegativeSplit ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-600 dark:text-zinc-400"}`}>
      {isNegativeSplit ? "Negative split" : "Positive split"}: second half {formatDuration(halves.diffSec)}{" "}
      {isNegativeSplit ? "faster" : "slower"} than the first.
    </p>
  );
}

export function LapSpreadSummary({ spread }: { spread: LapSpread }) {
  return (
    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
      Full laps: fastest {formatDuration(spread.fastest.durationSec)} ({spread.fastest.label}), slowest{" "}
      {formatDuration(spread.slowest.durationSec)} ({spread.slowest.label}),{" "}
      <span title="Standard deviation of the full 400 m lap times">spread ±{spread.stdDevSec.toFixed(1)} s</span>.
    </p>
  );
}
