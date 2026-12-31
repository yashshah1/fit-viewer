"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ActivityListError, fetchActivityPage } from "@/lib/strava/fetchActivities";
import { anniversaryWindows, isSameRace, type RaceIdentity } from "@/lib/strava/sameRace";
import type { ActivitySummary } from "@/lib/strava/types";
import { isUnits, type Units } from "@/lib/units";
import { Dialog } from "./Dialog";
import { StravaActivityBrowser } from "./StravaSearch";
import { StravaSearchTable, type ActivitySelection } from "./StravaSearchTable";
import { useStoredState } from "./useStoredState";

type Props = {
  race: RaceIdentity & { startMs: number; stravaActivityId?: number };
  onPick: (activities: ActivitySummary[]) => void;
  /** How many more races fit. */
  room: number;
  onReconnectNeeded: () => void;
  onClose: () => void;
};

type SameRaceResult = { activities: ActivitySummary[] } | { errorMessage: string };

/**
 * Reopening the dialog for the same race reuses the earlier scan instead of spending another
 * handful of Strava's 100 reads per 15 minutes. It lives only as long as the page.
 */
const sameRaceCache = new Map<string, ActivitySummary[]>();

export function StravaCompareDialog({ race, onPick, room, onReconnectNeeded, onClose }: Props) {
  const [units] = useStoredState<Units>("units", "km", isUnits);
  const sameRace = useSameRaceActivities(race, onReconnectNeeded);
  const [picked, setPicked] = useState<ActivitySummary[]>([]);
  const selection: ActivitySelection = {
    ids: new Set(picked.map(({ id }) => id)),
    onToggle: (activity) =>
      setPicked((current) => (current.some(({ id }) => id === activity.id) ? current.filter(({ id }) => id !== activity.id) : [...current, activity])),
    isFull: picked.length >= room,
  };
  const pickOne = (activity: ActivitySummary) => onPick([activity]);

  return (
    <Dialog title="Compare with Strava activities" onClose={onClose}>
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">Same race, other years</h3>
        <p className="text-sm text-muted">Activities within three weeks of this date in other years, of a similar distance, from the same start.</p>
        {sameRace == null && <p className="text-sm text-muted">Looking through other years…</p>}
        {sameRace && "errorMessage" in sameRace && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{sameRace.errorMessage}</p>}
        {sameRace && "activities" in sameRace && sameRace.activities.length === 0 && (
          <p className="text-sm text-muted">None found. Search all activities below.</p>
        )}
        {sameRace && "activities" in sameRace && sameRace.activities.length > 0 && (
          <StravaSearchTable activities={sameRace.activities} units={units} onPick={pickOne} selection={selection} />
        )}
      </section>

      <section className="flex flex-col gap-3 border-t border-floating-border pt-5">
        <h3 className="font-medium">All activities</h3>
        <StravaActivityBrowser onReconnectNeeded={onReconnectNeeded} onPick={pickOne} selection={selection} />
      </section>
      {picked.length > 0 && (
        <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-4 rounded-b-lg border-t border-floating-border bg-floating px-5 py-3 text-sm">
          <button
            type="button"
            onClick={() => onPick(picked)}
            className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {picked.length === 1 ? "Compare 1 race" : `Compare ${picked.length} races`}
          </button>
          {selection.isFull && <span className="text-muted">That&apos;s as many as fit.</span>}
        </div>
      )}
    </Dialog>
  );
}

/** Null while loading. One request per year, since each anniversary window rarely holds a full page. */
function useSameRaceActivities(race: Props["race"], onReconnectNeeded: () => void): SameRaceResult | null {
  const cacheKey = `${race.startMs}:${race.distanceM}`;
  const [result, setResult] = useState<{ cacheKey: string; result: SameRaceResult } | null>(null);
  const reconnect = useEffectEvent(onReconnectNeeded);
  const identity = useEffectEvent(() => race);

  useEffect(() => {
    if (sameRaceCache.has(cacheKey)) return;
    const { startMs, stravaActivityId, ...raceIdentity } = identity();
    const controller = new AbortController();
    Promise.all(anniversaryWindows(startMs).map((window) => fetchActivityPage(window, 1, controller.signal)))
      .then((pages) => {
        const matches = pages
          .flat()
          .filter((activity) => activity.id !== stravaActivityId && isSameRace(activity, raceIdentity))
          .sort((a, b) => b.startDateLocal.localeCompare(a.startDateLocal));
        sameRaceCache.set(cacheKey, matches);
        setResult({ cacheKey, result: { activities: matches } });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ActivityListError && error.needsReconnect) return reconnect();
        const errorMessage = error instanceof ActivityListError ? error.message : "Couldn't reach Strava. Try again in a moment.";
        setResult({ cacheKey, result: { errorMessage } });
      });
    return () => controller.abort();
  }, [cacheKey]);

  const cached = sameRaceCache.get(cacheKey);
  if (cached) return { activities: cached };
  return result?.cacheKey === cacheKey ? result.result : null;
}
