"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { filterActivities } from "@/lib/strava/filterActivities";
import { ActivityListError, activityPages, MAX_PAGES, PAGE_SIZE } from "@/lib/strava/fetchActivities";
import { isSameRace, type RaceIdentity } from "@/lib/strava/sameRace";
import type { ActivitySummary } from "@/lib/strava/types";
import { isUnits, type Units } from "@/lib/units";
import { MAX_COMPARED_RACES } from "./compare/comparedRaces";
import { PickedActivitiesBar, usePickedActivities } from "./PickedActivities";
import { NO_FILTER_INPUTS, StravaSearchFilters, toActivityFilters } from "./StravaSearchFilters";
import { StravaSearchTable, type ActivitySelection } from "./StravaSearchTable";
import { useStoredState } from "./useStoredState";

/** Typing a year into a date input changes it once per digit; wait so each keystroke isn't a Strava request. */
const RANGE_SETTLE_MS = 400;

type DateRange = { from: string; to: string };

type LoadedActivities = {
  /** The range these were fetched for; a different one means a fetch is still pending. */
  dateRange: DateRange | null;
  activities: ActivitySummary[];
  isComplete: boolean;
  errorMessage: string | null;
};

const subscribeToNothing = () => () => {};

/**
 * The stored units and today's date exist only in the browser. Showing a placeholder until then keeps the
 * prerendered page static and stops the server's guess from mismatching the browser's values.
 */
export function StravaSearch() {
  const router = useRouter();
  const isInBrowser = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  if (!isInBrowser) return <p className="text-sm text-muted">Loading…</p>;
  return <StravaSearchToCompare onReconnectNeeded={() => router.replace("/")} onCompare={(ids) => router.push(`/compare?strava=${ids.join()}`)} />;
}

/** A row opens its race; ticking several compares them. */
function StravaSearchToCompare({ onReconnectNeeded, onCompare }: { onReconnectNeeded: () => void; onCompare: (ids: number[]) => void }) {
  const { picked, selection } = usePickedActivities(MAX_COMPARED_RACES);
  return (
    <>
      <StravaActivityBrowser onReconnectNeeded={onReconnectNeeded} selection={selection} similarTo={similarToPicked(picked)} />
      <PickedActivitiesBar
        picked={picked}
        isFull={selection.isFull}
        onConfirm={(activities) => onCompare(activities.map(({ id }) => id))}
        className="mx-0 mb-0 mt-4 rounded-none bg-background px-0"
      />
    </>
  );
}

/** What repeats of a route have in common, for finding the rest of them. */
export type SimilarTo = RaceIdentity & { label: string };

/** The first run picked stands for the route. */
export function similarToPicked([first]: ActivitySummary[]): SimilarTo | undefined {
  return first && { distanceM: first.distanceM, start: first.start, label: first.name };
}

type BrowserProps = {
  onReconnectNeeded: () => void;
  /** Picking a row calls this instead of opening the activity, as the compare dialog does. */
  onPick?: (activity: ActivitySummary) => void;
  selection?: ActivitySelection;
  /** Offers to list only runs of this one's distance from its start. */
  similarTo?: SimilarTo;
};

/** Date range, filters and results; renders only in the browser (see `StravaSearch`). */
export function StravaActivityBrowser({ onReconnectNeeded, onPick, selection, similarTo }: BrowserProps) {
  const reconnect = useEffectEvent(onReconnectNeeded);
  const [units] = useStoredState<Units>("units", "km", isUnits);
  const [dateRange, setDateRange] = useState(lastTwelveMonths);
  const [loaded, setLoaded] = useState<LoadedActivities>({ dateRange: null, activities: [], isComplete: false, errorMessage: null });
  const [filterInputs, setFilterInputs] = useState(NO_FILTER_INPUTS);

  useEffect(() => {
    const range = epochRange(dateRange);
    if (!range) return;
    const controller = new AbortController();
    const timeoutId = setTimeout(async () => {
      let activities: ActivitySummary[] = [];
      try {
        for await (const page of activityPages(range, controller.signal)) {
          activities = [...activities, ...page];
          setLoaded({ dateRange, activities, isComplete: false, errorMessage: null });
        }
        setLoaded({ dateRange, activities, isComplete: true, errorMessage: null });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ActivityListError && error.needsReconnect) {
          reconnect();
          return;
        }
        setLoaded({ dateRange, activities, isComplete: true, errorMessage: errorMessage(error) });
      }
    }, RANGE_SETTLE_MS);
    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [dateRange]);

  const isRangeValid = epochRange(dateRange) != null;
  const isCurrent = loaded.dateRange === dateRange;
  const isLoading = isRangeValid && !(isCurrent && loaded.isComplete);
  const activities = useMemo(() => (isCurrent ? newestFirst(loaded.activities) : []), [isCurrent, loaded.activities]);
  const presentSportTypes = useMemo(() => [...new Set(activities.map((activity) => activity.sportType))].sort(), [activities]);
  const [isOnlySimilar, setIsOnlySimilar] = useState(false);
  const similarOnly = isOnlySimilar ? similarTo : undefined;
  const matchingActivities = useMemo(() => {
    const matching = filterActivities(activities, toActivityFilters(filterInputs, presentSportTypes, units));
    return similarOnly ? matching.filter((activity) => isSameRace(activity, similarOnly)) : matching;
  }, [activities, filterInputs, presentSportTypes, units, similarOnly]);

  return (
    <div className="flex flex-col gap-4">
      <DateRangeInputs dateRange={dateRange} onChange={setDateRange} />
      <StravaSearchFilters inputs={filterInputs} onChange={setFilterInputs} presentSportTypes={presentSportTypes} units={units} />
      {similarTo && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isOnlySimilar} onChange={(event) => setIsOnlySimilar(event.target.checked)} className="accent-orange-600" />
          Only runs from the same start and of the same distance as {similarTo.label}
        </label>
      )}
      <p className="text-sm text-muted tabular-nums" aria-live="polite">
        {!isRangeValid
          ? "Pick a start date on or before the end date."
          : isLoading
            ? `Loading… ${activities.length} activities`
            : activities.length > 0 && countText(matchingActivities.length, activities.length)}
      </p>
      {isCurrent && loaded.errorMessage && (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {loaded.errorMessage}
        </p>
      )}
      {!isLoading && isRangeValid && activities.length === 0 && !loaded.errorMessage && (
        <EmptyState title="No activities between these dates." hint="Try an earlier start date." />
      )}
      {activities.length > 0 && matchingActivities.length === 0 && (
        <EmptyState
          title="No activities match these filters."
          hint="Try fewer name words, more activity types, a wider distance or time range, or turn off Races only."
        />
      )}
      {matchingActivities.length > 0 && <StravaSearchTable activities={matchingActivities} units={units} onPick={onPick} selection={selection} />}
    </div>
  );
}

function countText(matchingCount: number, loadedCount: number): string {
  const count = `${matchingCount} of ${loadedCount} activities`;
  // Past the page cap the oldest or newest activities are missing, which the count alone wouldn't show.
  return loadedCount >= PAGE_SIZE * MAX_PAGES ? `${count} (the most one search loads; narrow the dates to see the rest)` : count;
}

function DateRangeInputs({ dateRange, onChange }: { dateRange: DateRange; onChange: (dateRange: DateRange) => void }) {
  const inputClassName = "rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-muted">From</span>
        <input type="date" value={dateRange.from} max={dateRange.to} onChange={(event) => onChange({ ...dateRange, from: event.target.value })} className={inputClassName} />
      </label>
      <label className="flex items-center gap-2">
        <span className="text-muted">To</span>
        <input type="date" value={dateRange.to} min={dateRange.from} onChange={(event) => onChange({ ...dateRange, to: event.target.value })} className={inputClassName} />
      </label>
    </div>
  );
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="rounded-lg border border-dashed border-zinc-300 px-4 py-8 text-center text-sm dark:border-zinc-700">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-muted">{hint}</p>
    </div>
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof ActivityListError) return error.message;
  return "Couldn't reach the server. Check your connection and try again.";
}

function lastTwelveMonths(): DateRange {
  const today = new Date();
  const yearAgo = new Date(today.getFullYear() - 1, today.getMonth(), today.getDate());
  return { from: localDateString(yearAgo), to: localDateString(today) };
}

function localDateString(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** From the start of `from` to the end of `to`, in the viewer's time zone; null while a date is blank or the range is backwards. */
function epochRange({ from, to }: DateRange): { after: number; before: number } | null {
  if (!from || !to) return null;
  const after = new Date(`${from}T00:00`).getTime() / 1000;
  const endOfTo = new Date(`${to}T00:00`);
  endOfTo.setDate(endOfTo.getDate() + 1);
  const before = endOfTo.getTime() / 1000;
  return Number.isFinite(after) && Number.isFinite(before) && after < before ? { after, before } : null;
}

/** Strava returns a search bounded by `after` oldest first, but the latest runs are the ones people look for. */
function newestFirst(activities: ActivitySummary[]): ActivitySummary[] {
  return [...activities].sort((a, b) => b.startDateLocal.localeCompare(a.startDateLocal));
}
