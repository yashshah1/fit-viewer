"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { classMerge } from "@/lib/classMerge";
import { RACE_METRICS, type RaceMetricKey } from "@/lib/compare/raceMetrics";
import { MAX_RACES } from "@/lib/compare/raceColors";
import { courseMates, distanceGroups, raceSummary, type SummaryDistanceMode } from "@/lib/compare/raceSummary";
import type { LoadedRace } from "@/lib/loadedRace";
import { parseActivityIds } from "@/lib/strava/fetchRace";
import { isUnits, type Units } from "@/lib/units";
import { readableParams } from "@/lib/viewState";
import { Dialog } from "../Dialog";
import { FileInputLabel } from "../FileInputLabel";
import { PickedActivitiesBar, usePickedActivities } from "../PickedActivities";
import { SegmentedControl } from "../RaceControls";
import { openInReview } from "../reviewSet";
import { ConnectWithStrava } from "../StartChooser";
import { similarToPicked, StravaActivityBrowser } from "../StravaSearch";
import { TrackDropzone } from "../TrackDropzone";
import { useStoredState } from "../useStoredState";
import { useStravaAthlete } from "../useStravaAthlete";
import { clearComparedRaces, MAX_COMPARED_RACES, removeComparedRace, useComparedRaces } from "./comparedRaces";
import { SummaryTable } from "./SummaryTable";
import { TrendChart } from "./TrendChart";
import { useRaceConditions } from "./useRaceConditions";
import { useRaceLoader, type LoadProblem, type StravaPick } from "./useRaceLoader";

const DISTANCE_MODES: readonly SummaryDistanceMode[] = ["official", "watch"];
const DISTANCE_MODE_LABELS: Record<SummaryDistanceMode, string> = { official: "Official", watch: "Watch" };
const isDistanceMode = (value: unknown): value is SummaryDistanceMode => DISTANCE_MODES.some((mode) => mode === value);
const TREND_METRICS = RACE_METRICS.filter(({ trendTicks }) => trendTicks != null);
const isTrendKey = (value: unknown): value is RaceMetricKey => TREND_METRICS.some(({ key }) => key === value);
const UNITS: readonly Units[] = ["km", "mi"];

const ADD_BUTTON = "rounded-md border border-zinc-400 px-3 py-1.5 font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800";

/** Compares any set of races by their whole-race numbers, whatever course each was on. */
export function RaceComparer() {
  const races = useComparedRaces();
  const { loadingStrava, problems, report, addFiles, addStravaRaces } = useRaceLoader();
  const { athlete } = useStravaAthlete();
  const [units, setUnits] = useStoredState<Units>("units", "km", isUnits);
  const [distanceMode, setDistanceMode] = useStoredState<SummaryDistanceMode>("compareDistance", "official", isDistanceMode);
  const [trendKey, setTrendKey] = useStoredState<RaceMetricKey>("compareTrend", "adjustedPace", isTrendKey);
  const trendMetric = TREND_METRICS.find(({ key }) => key === trendKey)!;
  const [isPickingFromStrava, setIsPickingFromStrava] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const conditionsById = useRaceConditions(races);
  const groups = useMemo(() => distanceGroups(races.map((race) => raceSummary(race, distanceMode))), [races, distanceMode]);
  const router = useRouter();
  const stravaParam = useSearchParams().get("strava");

  const loadFromLink = useEffectEvent((picks: StravaPick[]) => addStravaRaces(picks));
  useEffect(() => {
    const ids = parseActivityIds(stravaParam);
    if (ids.length > 0) loadFromLink(ids.map((id) => ({ id, name: `Activity ${id}` })));
  }, [stravaParam]);

  // Only Strava races can be fetched again after a reload; dropped files are gone.
  const reloadableIds = [...races.flatMap((race) => race.stravaActivityId ?? []), ...loadingStrava.map(({ id }) => id)].join();
  useEffect(() => {
    // The first render of a link knows none of its races yet, and mustn't wipe them from it.
    if (!reloadableIds && races.length === 0) return;
    const query = readableParams(new URLSearchParams(reloadableIds ? { strava: reloadableIds } : {}));
    window.history.replaceState(null, "", query ? `/compare?${query}` : "/compare");
  }, [reloadableIds, races.length]);

  function review(race: LoadedRace, others: LoadedRace[]) {
    openInReview({ race, others });
    router.push("/");
  }

  function clearAll() {
    clearComparedRaces();
    window.history.replaceState(null, "", "/compare");
  }

  const isEmpty = races.length === 0 && loadingStrava.length === 0;
  const isFull = races.length + loadingStrava.length >= MAX_COMPARED_RACES;
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Compare races</h1>
        <Link href="/" className="text-sm text-zinc-600 underline underline-offset-2 dark:text-zinc-400">
          Review a race
        </Link>
      </div>
      {isEmpty ? (
        <>
          <p className="max-w-2xl text-zinc-600 dark:text-zinc-400">
            See any races side by side, on any course: pace with the hills and the heat taken out, heart rate, and how each distance is changing over time.
          </p>
          <div className="max-w-2xl">
            <TrackDropzone onFiles={addFiles} hint="Several .fit or .gpx files at once. They stay on your computer." />
          </div>
          {athlete === null && <ConnectWithStrava />}
          {athlete && (
            <button type="button" onClick={() => setIsPickingFromStrava(true)} className={classMerge(ADD_BUTTON, "self-start")}>
              Choose from Strava
            </button>
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {!isFull && (
              <FileInputLabel accept=".fit,.gpx" onFiles={addFiles} className={ADD_BUTTON}>
                Add files
              </FileInputLabel>
            )}
            {!isFull && athlete && (
              <button type="button" onClick={() => setIsPickingFromStrava(true)} className={ADD_BUTTON}>
                Add from Strava
              </button>
            )}
            <button type="button" onClick={clearAll} className="px-1 text-muted underline underline-offset-2">
              Clear all
            </button>
          </div>
          <span className="flex items-center gap-2" title="Official measures a race over its official distance where the watch came close to it">
            <span className="text-muted">Distance</span>
            <SegmentedControl options={DISTANCE_MODES} value={distanceMode} onChange={setDistanceMode} label={(mode) => DISTANCE_MODE_LABELS[mode]} />
          </span>
          <span className="flex items-center gap-2">
            <span className="text-muted">Units</span>
            <SegmentedControl options={UNITS} value={units} onChange={setUnits} />
          </span>
          <label className="flex items-center gap-2">
            <span className="text-muted">Trend</span>
            <select
              value={trendKey}
              onChange={(event) => setTrendKey(event.target.value as RaceMetricKey)}
              className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
            >
              {TREND_METRICS.map(({ key, label, fullName }) => (
                <option key={key} value={key}>
                  {fullName ?? label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {loadingStrava.length > 0 && (
        <p aria-live="polite" className="text-sm text-muted">
          Loading {loadingStrava.length === 1 ? "1 race" : `${loadingStrava.length} races`} from Strava…
        </p>
      )}
      <LoadProblems problems={problems} />
      {groups.length > 0 && (
        <SummaryTable
          groups={groups}
          conditionsById={conditionsById}
          units={units}
          hoveredId={hoveredId}
          onHover={setHoveredId}
          renderGroupChart={({ summaries }) => {
            const points = summaries.flatMap((summary) => {
              const value = trendMetric.value(summary, conditionsById.get(summary.id));
              return value == null ? [] : [{ id: summary.id, name: summary.race.name, startMs: summary.race.startMs, value }];
            });
            return points.length > 1 && <TrendChart metric={trendMetric} points={points} units={units} hoveredId={hoveredId} onHover={setHoveredId} />;
          }}
          onOpen={({ race }) => review(race, [])}
          renderActions={(summary, group) => {
            const { id, race } = summary;
            const mates = courseMates(summary, group).slice(0, MAX_RACES - 1);
            return (
              <span className="inline-flex items-baseline gap-3">
                {mates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => review(race, mates.map((mate) => mate.race))}
                    title={`Open in Review with ${mates.length === 1 ? "the other race" : `the ${mates.length} other races`} from the same start, split by split`}
                    className="underline underline-offset-2"
                  >
                    Splits vs {mates.length}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeComparedRace(id)}
                  aria-label={`Remove ${race.name}`}
                  title="Remove"
                  className="text-muted hover:text-zinc-900 dark:hover:text-zinc-100"
                >
                  ✕
                </button>
              </span>
            );
          }}
        />
      )}
      {isPickingFromStrava && (
        <StravaPicker
          room={MAX_COMPARED_RACES - races.length - loadingStrava.length}
          onPick={(picks) => {
            setIsPickingFromStrava(false);
            addStravaRaces(picks);
          }}
          onReconnectNeeded={() => {
            setIsPickingFromStrava(false);
            report("Strava", { message: "Your connection has expired. Connect again.", needsReconnect: true });
          }}
          onClose={() => setIsPickingFromStrava(false)}
        />
      )}
    </main>
  );
}

type StravaPickerProps = { room: number; onPick: (picks: StravaPick[]) => void; onReconnectNeeded: () => void; onClose: () => void };

function StravaPicker({ room, onPick, onReconnectNeeded, onClose }: StravaPickerProps) {
  const { picked, selection } = usePickedActivities(room);
  return (
    <Dialog title="Add Strava activities" onClose={onClose}>
      <StravaActivityBrowser onReconnectNeeded={onReconnectNeeded} onPick={(activity) => onPick([activity])} selection={selection} similarTo={similarToPicked(picked)} />
      <PickedActivitiesBar picked={picked} isFull={selection.isFull} onConfirm={onPick} />
    </Dialog>
  );
}

function LoadProblems({ problems }: { problems: LoadProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <div role="alert" className="flex flex-col items-start gap-1 text-sm text-red-600 dark:text-red-400">
      {problems.map(({ name, message }, index) => (
        <p key={index}>
          {name}: {message}
        </p>
      ))}
      {problems.some(({ needsReconnect }) => needsReconnect) && <ConnectWithStrava />}
    </div>
  );
}
