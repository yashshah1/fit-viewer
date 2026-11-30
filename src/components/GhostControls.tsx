"use client";

import { useState } from "react";
import type { GhostPlan, PacingStrategy } from "@/lib/compare/ghost";
import { formatDuration, parseDuration } from "@/lib/format";

const STRATEGY_LABELS: Record<PacingStrategy, string> = {
  "even-pace": "Even pace",
  "even-effort": "Even effort (GAP)",
  "negative-split": "Negative split",
};

export function ghostName(plan: GhostPlan): string {
  const strategy = {
    "even-pace": "even pace",
    "even-effort": "even effort",
    "negative-split": `negative split by ${formatDuration(plan.negativeSplitSec)}`,
  }[plan.strategy];
  return `Ghost ${formatDuration(plan.targetSec)} (${strategy})`;
}

type Props = {
  plan: GhostPlan;
  onPlanChange: (plan: GhostPlan) => void;
  /** Even effort only differs from even pace where the course climbs, which a track doesn't. */
  canPaceByEffort: boolean;
};

/**
 * Typed times apply on Enter or when leaving the field: half-typed values like "1:2" are valid
 * durations and would briefly send the ghost off at a 62-second pace.
 */
export function GhostControls({ plan, onPlanChange, canPaceByEffort }: Props) {
  const [targetText, setTargetText] = useState(formatDuration(plan.targetSec));
  const [marginText, setMarginText] = useState(formatDuration(plan.negativeSplitSec));
  const isTargetValid = parseDuration(targetText) != null;
  const strategies = Object.entries(STRATEGY_LABELS).filter(([value]) => canPaceByEffort || value !== "even-effort");

  function applyTarget() {
    const targetSec = parseDuration(targetText);
    if (targetSec) onPlanChange({ ...plan, targetSec });
  }

  function applyMargin() {
    const negativeSplitSec = parseDuration(marginText);
    if (negativeSplitSec != null) onPlanChange({ ...plan, negativeSplitSec });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-zinc-500">Target</span>
        <input
          value={targetText}
          inputMode="numeric"
          aria-invalid={!isTargetValid}
          onChange={(event) => setTargetText(event.target.value)}
          onBlur={applyTarget}
          onKeyDown={(event) => event.key === "Enter" && applyTarget()}
          className="w-24 rounded-md border border-zinc-300 bg-transparent px-2 py-1 tabular-nums aria-[invalid=true]:border-red-500 dark:border-zinc-700"
        />
      </label>
      <label className="flex items-center gap-2">
        <span className="text-zinc-500">Strategy</span>
        <select
          value={plan.strategy}
          onChange={(event) => onPlanChange({ ...plan, strategy: event.target.value as PacingStrategy })}
          className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
        >
          {strategies.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {plan.strategy === "negative-split" && (
        <label className="flex items-center gap-2">
          <span className="text-zinc-500">Second half faster by</span>
          <input
            value={marginText}
            inputMode="numeric"
            onChange={(event) => setMarginText(event.target.value)}
            onBlur={applyMargin}
            onKeyDown={(event) => event.key === "Enter" && applyMargin()}
            className="w-20 rounded-md border border-zinc-300 bg-transparent px-2 py-1 tabular-nums dark:border-zinc-700"
          />
        </label>
      )}
    </div>
  );
}
