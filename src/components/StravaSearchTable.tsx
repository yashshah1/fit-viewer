import Link from "next/link";
import type { ActivitySummary } from "@/lib/strava/types";
import { formatDuration } from "@/lib/format";
import { formatDistance, paceInUnits, type Units } from "@/lib/units";

type Props = {
  activities: ActivitySummary[];
  units: Units;
};

/** "TrailRun" reads as "Trail Run". */
export function sportTypeLabel(sportType: string): string {
  return sportType.replace(/([a-z])([A-Z])/g, "$1 $2");
}

export function StravaSearchTable({ activities, units }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-xs uppercase tracking-wide text-zinc-500">
          <tr>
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
            <ActivityRow key={activity.id} activity={activity} units={units} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActivityRow({ activity, units }: { activity: ActivitySummary; units: Units }) {
  const mutedCell = "whitespace-nowrap py-2 pl-3 text-right text-zinc-600 dark:text-zinc-400";
  return (
    // The name link stretches over the whole row, so any part of it opens or middle-clicks the activity.
    <tr className="relative border-t border-zinc-200 hover:bg-zinc-50 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-orange-500 dark:border-zinc-800 dark:hover:bg-zinc-900">
      <td className="whitespace-nowrap py-2 pl-1 text-zinc-600 dark:text-zinc-400">{formatActivityDate(activity.startDateLocal)}</td>
      <td className="py-2 pl-3">
        <span className="flex min-w-48 items-center gap-2">
          <Link
            href={`/?strava=${activity.id}`}
            prefetch={false}
            className="font-medium outline-none after:absolute after:inset-0"
          >
            {activity.name}
          </Link>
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
      <td className={`${mutedCell} pr-1`}>{Math.round(activity.elevationGainM)}</td>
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
