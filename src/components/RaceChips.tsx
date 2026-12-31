import type { ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";
import type { ComparisonTotals } from "@/lib/compare/entrant";
import { REFERENCE_COLOR_VAR } from "@/lib/compare/raceColors";
import { formatDuration, formatGap } from "@/lib/format";
import { RaceMarker } from "./RaceMarker";

/** `totals` is null when the race never lined up with the open one. */
export type RaceChip = { id: string; label: string; name: string; colorVar: string; totals: ComparisonTotals | null };

type Props = {
  reference: { label: string; name: string; seconds: number };
  chips: RaceChip[];
  focusedId: string | null;
  onFocus: (id: string) => void;
  onRemove: (id: string) => void;
  /** What follows the last race: the ways to add another. */
  children: ReactNode;
};

const CHIP = "flex shrink-0 items-baseline sm:max-w-full sm:shrink gap-2 rounded-md border px-2 py-1 tabular-nums";

/** Every race being compared, one chip each, with how far behind or ahead of the open race it finished. */
export function RaceChips({ reference, chips, focusedId, onFocus, onRemove, children }: Props) {
  return (
    // On a phone the chips are one row that scrolls sideways, so they don't push the chart off the screen.
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 text-sm sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
      <span title={reference.name} className={classMerge(CHIP, "border-transparent pl-0")}>
        <RaceMarker race={{ label: reference.label, colorVar: REFERENCE_COLOR_VAR }} />
        <span className="font-semibold">{formatDuration(reference.seconds)}</span>
      </span>
      {chips.map(({ id, label, name, colorVar, totals }) => (
        <span
          key={id}
          className={classMerge(CHIP, id === focusedId ? "border-zinc-500 dark:border-zinc-400" : "border-zinc-200 dark:border-zinc-800")}
        >
          <button
            type="button"
            aria-pressed={id === focusedId}
            title={totals && totals.scope !== "overall" ? `${name}, timed ${totals.scope}` : name}
            onClick={() => onFocus(id)}
            className="flex min-w-0 items-baseline gap-2"
          >
            <RaceMarker race={{ label, colorVar }} />
            {totals ? (
              <>
                <span className="font-semibold">{formatDuration(totals.otherSec)}</span>
                <span className="text-zinc-600 dark:text-zinc-400">{formatGap(totals.otherSec - totals.referenceSec)}</span>
                {totals.scope !== "overall" && <span className="text-muted">shared part</span>}
              </>
            ) : (
              <span className="text-muted">not on this route</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onRemove(id)}
            aria-label={`Stop comparing ${label}`}
            className="text-muted hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            ✕
          </button>
        </span>
      ))}
      {children}
    </div>
  );
}
