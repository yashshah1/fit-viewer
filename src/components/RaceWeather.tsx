"use client";

import { faWind } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Fragment, Suspense, use, useEffect, useId, useMemo, useRef, useState } from "react";
import { classMerge } from "@/lib/classMerge";
import type { ParsedRace } from "@/lib/track";
import { describeConditions, fetchRaceConditions, openMeteoUrl, raceWindow, type RaceConditions, type RaceWindow } from "@/lib/weather/raceWeather";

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

/** The race's weather in a few words beside its stats, with the details on hover, focus or click. */
export function RaceWeather({ race }: { race: ParsedRace }) {
  // Finding the start and finish walks the whole track, which shouldn't happen on every hover.
  const raceTimeAndPlace = useMemo(() => raceWindow(race.track, race.startMs), [race]);
  if (!raceTimeAndPlace) return null;
  return (
    <Suspense
      fallback={<span aria-label="Loading weather" className="inline-block h-3.5 w-28 animate-pulse self-center rounded bg-zinc-100 dark:bg-zinc-800" />}
    >
      <WeatherSummary raceTimeAndPlace={raceTimeAndPlace} />
    </Suspense>
  );
}

function WeatherSummary({ raceTimeAndPlace }: { raceTimeAndPlace: RaceWindow }) {
  const result = use(loadConditions(raceTimeAndPlace));
  // An error in the stats line would be louder than the weather it replaces.
  return result === "unavailable" ? null : <WeatherPopover conditions={result} />;
}

/** Also shows a plan's forecast, which comes in the same shape. */
export function WeatherPopover({ conditions }: { conditions: RaceConditions }) {
  const description = describeConditions(conditions);
  const panelId = useId();
  /** Pinned by a click, since Safari doesn't focus a clicked button and hover doesn't exist on touch. */
  const [isPinned, setIsPinned] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPinned) return;
    const unpinOutside = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setIsPinned(false);
    };
    document.addEventListener("pointerdown", unpinOutside);
    return () => document.removeEventListener("pointerdown", unpinOutside);
  }, [isPinned]);

  return (
    <div ref={wrapperRef} className="group relative inline-flex">
      <button
        type="button"
        aria-expanded={isPinned}
        aria-controls={panelId}
        onClick={() => setIsPinned((pinned) => !pinned)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setIsPinned(false);
        }}
        className="-mx-1.5 inline-flex items-baseline gap-2.5 rounded px-1.5 text-sm tabular-nums text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2 focus-visible:outline-zinc-400 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <span>{description.temperature}</span>
        <span className="inline-flex items-baseline gap-1">
          <FontAwesomeIcon icon={faWind} className="self-center text-zinc-400 dark:text-zinc-500" />
          <span className="sr-only">Wind</span>
          {description.windSpeed}
          {description.windTowardDeg != null && <WindArrow towardDeg={description.windTowardDeg} />}
        </span>
        {description.isRainy && <span>rain</span>}
      </button>
      {/* Padding rather than margin above the panel, so the pointer can cross the gap without the panel closing. */}
      <div
        id={panelId}
        role="region"
        aria-label="Race weather"
        className={classMerge(isPinned ? "block" : "hidden group-focus-within:block group-hover:block", "absolute left-0 top-full z-[1001] pt-1.5")}
      >
        <div className="w-64 rounded-md border border-floating-border bg-floating p-3 text-sm shadow-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
            {description.details.map(({ label, value }) => (
              <Fragment key={label}>
                <dt className="text-muted">{label}</dt>
                <dd>{value}</dd>
              </Fragment>
            ))}
          </dl>
          <p className="mt-3 border-t border-floating-border pt-2 text-xs text-muted">
            Hourly model weather near the start and finish. Wind is measured 10 m up, so runners feel less.{" "}
            {/* Open-Meteo's licence asks for this credit wherever its data is shown. */}
            <a href="https://open-meteo.com/" target="_blank" rel="noopener" className="underline underline-offset-2">
              Weather data by Open-Meteo.com
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

/** Drawn pointing north and turned, so it matches the map, which is always north-up. */
function WindArrow({ towardDeg }: { towardDeg: number }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden className="size-3 self-center" style={{ transform: `rotate(${towardDeg}deg)` }}>
      <path d="M5 0.5 L8.5 5 H6 V9.5 H4 V5 H1.5 Z" fill="currentColor" />
    </svg>
  );
}
