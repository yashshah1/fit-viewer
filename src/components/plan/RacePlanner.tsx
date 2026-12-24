"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { analyzeRace, detectRaceType, type RaceAnalysis } from "@/lib/analysis/analyzeRace";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import { planLegs } from "@/lib/plan/planLegs";
import {
  clockAtDistance,
  EMPTY_PLAN,
  evenOutRest,
  finishSec,
  gelDistances,
  legAtDistance,
  longestGelGapSec,
  nextGelDistance,
  plannedLegs,
  totalSec,
  type Gel,
  type RacePlan,
} from "@/lib/plan/racePlan";
import { isUnits, type Units } from "@/lib/units";
import { FileInputLabel } from "../FileInputLabel";
import { TrackDropzone } from "../TrackDropzone";
import { useStoredState } from "../useStoredState";
import { GoalBar } from "./GoalBar";
import { PlanCourse } from "./PlanCourse";
import { PlanLegRow } from "./PlanLegRow";
import { formatClock } from "./planText";

type PreviousRace = { name: string; startMs: number; analysis: RaceAnalysis };

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([candidate]) => candidate !== key));

const newGel = (distanceM: number): Gel => ({ id: crypto.randomUUID(), distanceM, note: "" });

export function RacePlanner() {
  const [race, setRace] = useState<PreviousRace | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    try {
      const { track, startMs, laps, totalKcal } = parseTrackFile(file.name, await file.arrayBuffer());
      // Trail races ignore the distance mode; road races are planned over their official distance.
      const analysis = analyzeRace(track, detectRaceType(track), "official", "km", laps, totalKcal);
      setRace({ name: file.name.replace(/\.(fit|gpx)$/i, ""), startMs, analysis });
      setError(null);
    } catch (caught) {
      setError(caught instanceof TrackParseError ? caught.message : "Could not read this file.");
    }
  }

  const errorMessage = error && (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {error}
    </p>
  );

  if (!race) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
          Review a race instead
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Plan a race</h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Start from the last time you ran this course. You&apos;ll see your time on every climb, descent and aid station, then set where to go
            faster.
          </p>
        </div>
        <TrackDropzone onFile={handleFile} />
        {errorMessage}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-5">
        <h1 className="text-lg font-bold tracking-tight">{race.name}</h1>
        <FileInputLabel accept=".fit,.gpx" onFile={handleFile} className="text-sm text-zinc-500 underline underline-offset-2">
          Use another race
        </FileInputLabel>
        <Link href="/" className="ml-auto text-sm text-zinc-500 underline underline-offset-2">
          Review a race
        </Link>
      </div>
      {errorMessage}
      {/* A plan's legs belong to one race, so another race starts a new plan. */}
      <PlanEditor key={race.startMs} analysis={race.analysis} />
    </main>
  );
}

const GEL_INTERVALS_MIN = [30, 40, 45, 60];

function PlanEditor({ analysis }: { analysis: RaceAnalysis }) {
  const [plan, setPlan] = useState<RacePlan>(EMPTY_PLAN);
  const [highlightedLegId, setHighlightedLegId] = useState<string | null>(null);
  const [gelIntervalMin, setGelIntervalMin] = useState(45);
  const [units] = useStoredState<Units>("units", "km", isUnits);
  const legs = useMemo(() => planLegs(analysis), [analysis]);
  const planned = useMemo(() => plannedLegs(legs, plan), [legs, plan]);
  const raceSec = finishSec(planned);
  const finishM = legs[legs.length - 1].endDistanceM;

  const gelsByLeg = useMemo(() => {
    const byLeg: Record<string, (Gel & { clockSec: number })[]> = {};
    for (const gel of [...plan.gels].sort((a, b) => a.distanceM - b.distanceM)) {
      const { id } = legAtDistance(planned, gel.distanceM).leg;
      (byLeg[id] ??= []).push({ ...gel, clockSec: clockAtDistance(planned, gel.distanceM) });
    }
    return byLeg;
  }, [plan.gels, planned]);

  const addGels = (distancesM: number[]) => setPlan((current) => ({ ...current, gels: [...current.gels, ...distancesM.map(newGel)] }));

  function changeGel(changed: Gel) {
    const distanceM = Math.min(finishM, Math.max(legs[0].startDistanceM, changed.distanceM));
    setPlan((current) => ({ ...current, gels: current.gels.map((gel) => (gel.id === changed.id ? { ...changed, distanceM } : gel)) }));
  }

  function setNote(legId: string, note: string | null) {
    setPlan((current) => ({ ...current, notes: note == null ? without(current.notes, legId) : { ...current.notes, [legId]: note } }));
  }

  return (
    <>
      <div className="sticky top-0 z-10 flex flex-col gap-2 border-b border-zinc-300 bg-(--background) pb-2 pt-2 sm:gap-3 sm:pt-3 dark:border-zinc-700">
        <GoalBar
          previousSec={totalSec(legs)}
          planSec={raceSec}
          goalSec={plan.goalSec}
          hasChanges={Object.keys(plan.changes).length > 0}
          onGoalChange={(goalSec) => setPlan((current) => ({ ...current, goalSec }))}
          onEvenOut={() => setPlan((current) => evenOutRest(legs, current))}
          onReset={() => setPlan((current) => ({ ...current, changes: {} }))}
        />
        <PlanCourse
          track={analysis.measuredTrack}
          planned={planned}
          gels={plan.gels}
          raceSec={raceSec}
          units={units}
          highlightedLegId={highlightedLegId}
          onHoverLeg={setHighlightedLegId}
          onAddGel={(distanceM) => addGels([distanceM])}
        />
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-zinc-600 dark:text-zinc-400">
          {plan.gels.length === 0 ? (
            <>
              <span>Click the course to add a gel, or</span>
              <button
                type="button"
                onClick={() => addGels(gelDistances(planned, gelIntervalMin * 60))}
                className="font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100"
              >
                add one every
              </button>
              <select
                value={gelIntervalMin}
                aria-label="Minutes between gels"
                onChange={(event) => setGelIntervalMin(Number(event.target.value))}
                className="rounded-md border border-zinc-300 bg-transparent px-1 py-0.5 dark:border-zinc-700"
              >
                {GEL_INTERVALS_MIN.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} min
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <span className="tabular-nums">
                {plan.gels.length} {plan.gels.length === 1 ? "gel" : "gels"}, longest gap {formatClock(longestGelGapSec(planned, plan.gels), raceSec)}
              </span>
              <button type="button" onClick={() => setPlan((current) => ({ ...current, gels: [] }))} className="underline underline-offset-2">
                Remove all
              </button>
            </>
          )}
        </div>
      </div>
      <div className="hidden grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,18rem)_9rem_11rem] gap-x-4 px-2 py-2 text-sm text-zinc-500 md:grid">
        <span>Clock</span>
        <span>Leg</span>
        <span className="flex justify-between">
          <span>Slower</span>
          <span>Last time</span>
          <span>Faster</span>
        </span>
        <span className="text-right">Planned</span>
      </div>
      <ol>
        {planned.map((row) => (
          <PlanLegRow
            key={row.leg.id}
            row={row}
            raceSec={raceSec}
            units={units}
            isSetByHand={plan.changes[row.leg.id]?.isByHand ?? false}
            isHighlighted={row.leg.id === highlightedLegId}
            note={plan.notes[row.leg.id]}
            gels={gelsByLeg[row.leg.id] ?? []}
            onHover={setHighlightedLegId}
            onChange={(savedSec) =>
              setPlan((current) => ({ ...current, changes: { ...current.changes, [row.leg.id]: { savedSec, isByHand: true } } }))
            }
            onReset={() => setPlan((current) => ({ ...current, changes: without(current.changes, row.leg.id) }))}
            onNoteChange={(note) => setNote(row.leg.id, note)}
            onAddGel={() => addGels([nextGelDistance(row.leg, plan.gels)])}
            onGelChange={changeGel}
            onGelRemove={(gelId) => setPlan((current) => ({ ...current, gels: current.gels.filter((gel) => gel.id !== gelId) }))}
          />
        ))}
        <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 px-2 py-3 md:grid-cols-[3.5rem_minmax(0,1fr)] md:gap-x-4 font-medium">
          <span className="tabular-nums">{formatClock(raceSec, raceSec)}</span>
          <span>Finish</span>
        </li>
      </ol>
    </>
  );
}
