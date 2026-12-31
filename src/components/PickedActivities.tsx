"use client";

import { useState } from "react";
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
      isFull: picked.length >= room,
    },
  };
}

/** Stays at the bottom of a dialog while anything is ticked. */
export function PickedActivitiesBar({ picked, isFull, onConfirm }: { picked: ActivitySummary[]; isFull: boolean; onConfirm: (picked: ActivitySummary[]) => void }) {
  if (picked.length === 0) return null;
  return (
    <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-4 rounded-b-lg border-t border-floating-border bg-floating px-5 py-3 text-sm">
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
