import type { Halves } from "@/lib/analysis/halves";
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
