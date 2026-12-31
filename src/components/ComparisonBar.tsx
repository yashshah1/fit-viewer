import { classMerge } from "@/lib/classMerge";
import { REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { formatDuration } from "@/lib/format";

/** The longest bar on each side; the biggest margin in the table gets it, the rest scale down. */
const MAX_BAR_PX = 40;

type Props = {
  /** Positive when the other race took longer, so this race was faster. */
  fasterBySec: number | null;
  /** The biggest margin among the rows on screen. */
  scaleSec: number;
  referenceLabel: string;
  label: string;
  /** The other race's colour. */
  colorVar: string;
};

/**
 * A bar pointing toward whichever race was faster over this stretch, in that race's colour,
 * with the margin written beside it. The column header names each side.
 */
export function ComparisonBar({ fasterBySec, scaleSec, referenceLabel, label, colorVar }: Props) {
  if (fasterBySec == null) return <span className="text-zinc-400">–</span>;
  if (Math.abs(fasterBySec) < 1) return <span className="block text-center text-muted">same</span>;

  const isReferenceFaster = fasterBySec > 0;
  const marginSec = Math.abs(fasterBySec);
  const barPx = Math.max(2, (marginSec / Math.max(scaleSec, 1)) * MAX_BAR_PX);
  const bar = (
    <span
      className={classMerge("inline-block h-2.5", isReferenceFaster ? "rounded-l" : "rounded-r")}
      style={{ width: barPx, background: `var(${isReferenceFaster ? REFERENCE_COLOR_VAR : colorVar})` }}
    />
  );
  const margin = <span className="tabular-nums text-zinc-600 dark:text-zinc-400">{formatDuration(marginSec)}</span>;

  return (
    <span
      className="grid grid-cols-[1fr_1px_1fr] items-center gap-x-1"
      title={`${isReferenceFaster ? referenceLabel : label} faster by ${formatDuration(marginSec)}`}
    >
      <span className="flex items-center justify-end gap-1">{isReferenceFaster && <>{margin}{bar}</>}</span>
      <span className="h-4 w-px bg-zinc-300 dark:bg-zinc-700" />
      <span className="flex items-center gap-1">{!isReferenceFaster && <>{bar}{margin}</>}</span>
    </span>
  );
}

/** Names the two sides of the bar column, each in its race's colour key. */
export function ComparisonBarHeader({ referenceLabel, label }: { referenceLabel: string; label: string }) {
  return (
    <span className="grid grid-cols-[1fr_1px_1fr] items-center gap-x-1 normal-case">
      <span className="text-right">◂ {referenceLabel} faster</span>
      <span />
      <span>{label} faster ▸</span>
    </span>
  );
}
