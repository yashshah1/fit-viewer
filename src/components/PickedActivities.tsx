"use client";

import { useState } from "react";
import { classMerge } from "@/lib/classMerge";
import type { ActivitySummary } from "@/lib/strava/types";
import type { ActivitySelection } from "./StravaSearchTable";

/** Activities ticked in a list or search, up to `room` of them. */
export function usePickedActivities(room: number): { picked: ActivitySummary[]; selection: ActivitySelection } {
  const [picked, setPicked] = useState<ActivitySummary[]>([]);
  const ids = new Set(picked.map(({ id }) => id));
  return {
    picked,
    selection: {
      ids,
      onToggle: (activity) => setPicked(ids.has(activity.id) ? picked.filter(({ id }) => id !== activity.id) : [...picked, activity]),
      onToggleAll: (activities) => {
        const others = activities.filter(({ id }) => !ids.has(id));
        const listedIds = new Set(activities.map(({ id }) => id));
        setPicked(others.length > 0 ? [...picked, ...others].slice(0, room) : picked.filter(({ id }) => !listedIds.has(id)));
      },
      isFull: picked.length >= room,
    },
  };
}

type BarProps = {
  picked: ActivitySummary[];
  isFull: boolean;
  onConfirm: (picked: ActivitySummary[]) => void;
  /** Fits it to the page it's on; by default it spans the bottom of a dialog. */
  className?: string;
};

/** Stays at the bottom of the list while anything is ticked. */
export function PickedActivitiesBar({ picked, isFull, onConfirm, className }: BarProps) {
  if (picked.length === 0) return null;
  return (
    <div className={classMerge("sticky bottom-0 -mx-5 -mb-5 flex items-center gap-4 rounded-b-lg border-t border-floating-border bg-floating px-5 py-3 text-sm", className)}>
      <button
        type="button"
        onClick={() => onConfirm(picked)}
        className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        {picked.length === 1 ? "Compare 1 race" : `Compare ${picked.length} races`}
      </button>
      {isFull && <span className="text-muted">That&apos;s as many as fit.</span>}
    </div>
  );
}
