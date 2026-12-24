"use client";

import { formatDuration } from "@/lib/format";
import { goalGapSec, isOnGoal, parseGoalTime } from "@/lib/plan/racePlan";
import { DraftInput } from "./DraftInput";

type Props = {
  startingPoint: { label: string; value: string };
  typicalSec: number;
  /** Null until the plan has times. */
  planSec: number | null;
  goalSec: number | null;
  hasChanges: boolean;
  onGoalChange: (goalSec: number) => void;
  onEvenOut: () => void;
  onReset: () => void;
};

export function GoalBar({ startingPoint, typicalSec, planSec, goalSec, hasChanges, onGoalChange, onEvenOut, onReset }: Props) {
  function applyGoal(text: string) {
    const typedSec = parseGoalTime(text, typicalSec);
    if (typedSec) onGoalChange(typedSec);
  }

  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-1 sm:gap-x-8 sm:gap-y-3">
      <div>
        <span className="block text-sm text-zinc-500">{startingPoint.label}</span>
        <span className="block py-1 text-xl font-semibold tabular-nums sm:text-2xl">{startingPoint.value}</span>
      </div>
      <label>
        <span className="block text-sm text-zinc-500">Goal time</span>
        <DraftInput
          autoFocus
          value={goalSec == null ? "" : formatDuration(goalSec)}
          onCommit={applyGoal}
          placeholder={formatDuration(Math.floor((typicalSec * 0.95) / 300) * 300)}
          className="w-32 rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-xl sm:w-36 sm:text-2xl font-semibold tabular-nums placeholder:font-normal placeholder:text-zinc-400 dark:border-zinc-700 dark:placeholder:text-zinc-600"
        />
      </label>
      <div className="flex-1 sm:min-w-56">
        <span className="hidden text-sm text-zinc-500 sm:block">{planSec == null ? "\u00a0" : `This plan finishes in ${formatDuration(planSec)}`}</span>
        <output className="block whitespace-nowrap py-1 text-lg font-semibold tabular-nums sm:text-2xl">{statusText(planSec, goalSec)}</output>
      </div>
      <div className="flex items-center gap-1 whitespace-nowrap text-sm sm:gap-2 sm:pb-1">
        {hasChanges && (
          <button type="button" onClick={onReset} className="rounded-md px-2 py-1.5 text-zinc-600 sm:px-3 sm:py-2 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900">
            Reset<span className="hidden sm:inline"> sliders</span>
          </button>
        )}
        <button
          type="button"
          onClick={onEvenOut}
          disabled={goalSec == null || planSec == null || goalGapSec(planSec, goalSec) === 0}
          title="Shares the difference across the legs you haven't set yourself"
          className="rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 disabled:opacity-40 sm:px-4 sm:py-2 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Even out the rest
        </button>
      </div>
    </div>
  );
}

function statusText(planSec: number | null, goalSec: number | null): string {
  if (goalSec == null || planSec == null) return "Enter your goal time";
  if (isOnGoal(planSec, goalSec)) return "You're on goal";
  const gapSec = goalGapSec(planSec, goalSec);
  return gapSec > 0 ? `${formatDuration(gapSec)} left to find` : `${formatDuration(gapSec)} to spare`;
}
