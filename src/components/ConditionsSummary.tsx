"use client";

import { Suspense, use, useMemo } from "react";
import type { ParsedRace } from "@/lib/track";
import { fetchRaceConditions, formatConditions, openMeteoUrl, raceWindow, type RaceConditions, type RaceWindow } from "@/lib/weather/raceWeather";

type Props = {
  race: ParsedRace;
  /** The compared race and the short labels (usually years) that tell the two lines apart. */
  comparison: { race: ParsedRace; label: string; referenceLabel: string } | null;
};

/** `unavailable` covers a failed request and a gap in the archive alike: either way there's nothing to show. */
type ConditionsResult = RaceConditions | "unavailable";

/**
 * Past weather doesn't change, so each race is fetched once per page. A failure stays cached too: the chart
 * re-renders on every hover, and retrying on each one would flood Open-Meteo. Reloading the page retries.
 */
const conditionsByUrl = new Map<string, Promise<ConditionsResult>>();

function loadConditions(raceTimeAndPlace: RaceWindow): Promise<ConditionsResult> {
  const url = openMeteoUrl(raceTimeAndPlace);
  const cached = conditionsByUrl.get(url);
  if (cached) return cached;
  const loading = fetchRaceConditions(raceTimeAndPlace)
    .then((conditions) => conditions ?? ("unavailable" as const))
    .catch(() => "unavailable" as const);
  conditionsByUrl.set(url, loading);
  return loading;
}

export function ConditionsSummary({ race, comparison }: Props) {
  // Finding the start and finish walks the whole track, which shouldn't happen on every hover.
  const raceTimeAndPlace = useMemo(() => raceWindow(race.track, race.startMs), [race]);
  const comparisonRace = comparison?.race;
  const comparisonTimeAndPlace = useMemo(() => comparisonRace && raceWindow(comparisonRace.track, comparisonRace.startMs), [comparisonRace]);
  if (!raceTimeAndPlace && !comparisonTimeAndPlace) return null;

  const lines = comparison
    ? [
        { label: comparison.referenceLabel, raceTimeAndPlace },
        { label: comparison.label, raceTimeAndPlace: comparisonTimeAndPlace ?? null },
      ]
    : [{ label: null, raceTimeAndPlace }];
  return (
    <div
      title="Hourly model weather near the start and finish, blended over the race. Wind is measured 10 m above the ground, so runners feel less of it."
      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm tabular-nums text-zinc-600 dark:text-zinc-400"
    >
      <span className="text-zinc-500">Conditions</span>
      <div className="flex flex-col">
        {lines.map(({ label, raceTimeAndPlace: lineTimeAndPlace }, index) => (
          <p key={index}>
            {label && <span className="font-semibold text-zinc-900 dark:text-zinc-100">{label}: </span>}
            {lineTimeAndPlace ? (
              // Each race gets its own boundary, so one race's weather shows while the other's is still loading.
              <Suspense fallback={<ConditionsSkeleton />}>
                <ConditionsText raceTimeAndPlace={lineTimeAndPlace} />
              </Suspense>
            ) : (
              "No GPS, so no weather"
            )}
          </p>
        ))}
      </div>
      {/* Open-Meteo's licence asks for this credit next to wherever its data is shown. */}
      <a href="https://open-meteo.com/" target="_blank" rel="noopener" className="text-xs text-zinc-500 underline underline-offset-2">
        Weather data by Open-Meteo.com
      </a>
    </div>
  );
}

function ConditionsText({ raceTimeAndPlace }: { raceTimeAndPlace: RaceWindow }) {
  const result = use(loadConditions(raceTimeAndPlace));
  return result === "unavailable" ? "Weather unavailable" : formatConditions(result);
}

/** Roughly the width of a conditions line, so the header doesn't shift when the weather arrives. */
function ConditionsSkeleton() {
  return (
    <span
      aria-label="Loading weather"
      className="inline-block h-3.5 w-72 animate-pulse rounded bg-zinc-100 align-middle dark:bg-zinc-800"
    />
  );
}
