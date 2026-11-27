import type { ActivityFilters, ActivitySummary } from "./types";

/** Runs in the browser over activities the server already narrowed by date, so `after` and `before` are ignored. */
export function filterActivities(summaries: ActivitySummary[], filters: ActivityFilters): ActivitySummary[] {
  const nameWords = (filters.name ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const sportTypes = filters.sportTypes?.length ? new Set(filters.sportTypes) : null;

  return summaries.filter((summary) => {
    const lowerName = summary.name.toLowerCase();
    if (!nameWords.every((word) => lowerName.includes(word))) return false;
    if (sportTypes && !sportTypes.has(summary.sportType)) return false;
    if (!isInRange(summary.distanceM, filters.minDistanceM, filters.maxDistanceM)) return false;
    // Races are timed on the clock, so stops count.
    if (!isInRange(summary.elapsedSec, filters.minDurationSec, filters.maxDurationSec)) return false;
    return !filters.racesOnly || summary.isRace;
  });
}

function isInRange(value: number, min: number | undefined, max: number | undefined): boolean {
  return (min == null || value >= min) && (max == null || value <= max);
}
