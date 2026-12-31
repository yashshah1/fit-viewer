import Link from "next/link";
import { classMerge } from "@/lib/classMerge";
import type { ActivitySummary } from "@/lib/strava/types";
import { formatDuration } from "@/lib/format";
import { formatDistance, paceInUnits, type Units } from "@/lib/units";

type Props = {
  activities: ActivitySummary[];
  units: Units;
  /** When set, rows are buttons that pick the activity; otherwise they link to its analysis. */
  onPick?: (activity: ActivitySummary) => void;
  /** Adds a checkbox to each row, for picking several. */
  selection?: ActivitySelection;
};

export type ActivitySelection = {
  ids: Set<number>;
  onToggle: (activity: ActivitySummary) => void;
  /** Picks every activity listed that fits, or lets them all go when they're all picked. */
  onToggleAll: (activities: ActivitySummary[]) => void;
  /** No more can be picked, so only the picked ones respond. */
  isFull: boolean;
};

/** "TrailRun" reads as "Trail Run". */
export function sportTypeLabel(sportType: string): string {
  return sportType.replace(/([a-z])([A-Z])/g, "$1 $2");
}

export function StravaSearchTable({ activities, units, onPick, selection }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-xs uppercase tracking-wide text-muted">
          <tr>
            {selection && (
              <th className="w-8 py-2 pl-1">
                <input
                  type="checkbox"
                  aria-label="Pick all"
                  title="Pick all"
                  checked={activities.every(({ id }) => selection.ids.has(id))}
                  onChange={() => selection.onToggleAll(activities)}
                  className="size-4 align-middle"
                />
              </th>
            )}
            <th className="py-2 pl-1 font-medium">Date</th>
            <th className="py-2 pl-3 font-medium">Name</th>
            <th className="py-2 pl-3 font-medium">Type</th>
            <th className="py-2 pl-3 text-right font-medium">{units}</th>
            <th className="py-2 pl-3 text-right font-medium">Time</th>
            <th className="whitespace-nowrap py-2 pl-3 text-right font-medium">Pace /{units}</th>
            <th className="whitespace-nowrap py-2 pl-3 pr-1 text-right font-medium">Elev m</th>
          </tr>
        </thead>
        <tbody>
          {activities.map((activity) => (
            <ActivityRow key={activity.id} activity={activity} units={units} onPick={onPick} selection={selection} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActivityRow({ activity, units, onPick, selection }: { activity: ActivitySummary } & Omit<Props, "activities">) {
  const isPicked = selection?.ids.has(activity.id) ?? false;
  const stretchedClassName = "text-left font-medium outline-none after:absolute after:inset-0";
  const mutedCell = "whitespace-nowrap py-2 pl-3 text-right text-zinc-600 dark:text-zinc-400";
  return (
    // The name link or button stretches over the whole row, so clicking anywhere on it opens or picks the activity.
    <tr className="relative border-t border-zinc-200 hover:bg-zinc-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-orange-500 dark:border-zinc-800 dark:hover:bg-zinc-800">
      {selection && (
        <td className="py-2 pl-1">
          {/* Above the name's button, which covers the rest of the row. */}
          <input
            type="checkbox"
            aria-label={`Pick ${activity.name}`}
            checked={isPicked}
            disabled={selection.isFull && !isPicked}
            onChange={() => selection.onToggle(activity)}
            className="relative z-10 size-4 align-middle"
          />
        </td>
      )}
      <td className="whitespace-nowrap py-2 pl-1 text-zinc-600 dark:text-zinc-400">{formatActivityDate(activity.startDateLocal)}</td>
      <td className="py-2 pl-3">
        <span className="flex min-w-48 items-center gap-2">
          {onPick ? (
            <button type="button" onClick={() => onPick(activity)} className={stretchedClassName}>
              {activity.name}
            </button>
          ) : (
            <Link href={`/?strava=${activity.id}`} prefetch={false} className={stretchedClassName}>
              {activity.name}
            </Link>
          )}
          {activity.isRace && (
            <span className="rounded bg-orange-100 px-1.5 py-0.5 text-xs font-medium text-orange-800 dark:bg-orange-950 dark:text-orange-300">
              Race
            </span>
          )}
        </span>
      </td>
      <td className="whitespace-nowrap py-2 pl-3 text-zinc-600 dark:text-zinc-400">{sportTypeLabel(activity.sportType)}</td>
      <td className={mutedCell}>{formatDistance(activity.distanceM, units)}</td>
      <td className="whitespace-nowrap py-2 pl-3 text-right font-semibold">{formatDuration(activity.elapsedSec)}</td>
      <td className={mutedCell}>{formatPace(activity, units)}</td>
      <td className={classMerge(mutedCell, "pr-1")}>{Math.round(activity.elevationGainM)}</td>
    </tr>
  );
}

/** Reads the calendar date as written, so a race shows the day it was run wherever it's viewed. */
function formatActivityDate(startDateLocal: string): string {
  const dateOnly = new Date(startDateLocal.slice(0, 10));
  return dateOnly.toLocaleDateString(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}

function formatPace(activity: ActivitySummary, units: Units): string {
  if (activity.distanceM <= 0) return "–";
  const secPerKm = activity.elapsedSec / (activity.distanceM / 1000);
  return formatDuration(paceInUnits(secPerKm, units));
}
