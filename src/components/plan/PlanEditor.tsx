"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { PlanLeg } from "@/lib/plan/planLegs";
import {
  clockAtDistance,
  evenOutRest,
  finishSec,
  legAtDistance,
  nextGelDistance,
  plannedLegs,
  type Gel,
  type RacePlan,
} from "@/lib/plan/racePlan";
import type { TrackPoint } from "@/lib/track";
import type { Units } from "@/lib/units";
import { GelBar } from "./GelBar";
import { GoalBar } from "./GoalBar";
import { PlanCourse } from "./PlanCourse";
import { PlanLegRow, type AidControls, type PlannedGel } from "./PlanLegRow";
import { BASELINE_TEXT, formatClock, formatTimeOfDay, type Baseline } from "./planText";
import { RaceSheet } from "./RaceSheet";

const without = <T,>(record: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([candidate]) => candidate !== key));

const newGel = (distanceM: number): Gel => ({ id: crypto.randomUUID(), distanceM, note: "" });

type Props = {
  name: string;
  track: TrackPoint[];
  legs: PlanLeg[];
  units: Units;
  /** What the middle of every slider means. */
  baseline: Baseline;
  /** Shown before the goal: the time to beat, or the course to run. */
  startingPoint: { label: string; value: string };
  /** Tells whether a goal of "4:30" means hours or minutes, and suggests one. */
  typicalSec: number;
  plan: RacePlan;
  onPlanChange: (change: (plan: RacePlan) => RacePlan) => void;
  onGoalChange: (goalSec: number) => void;
  /** False hides the legs, for a new course that has no times until it has a goal. */
  hasTimes: boolean;
  /** Settings that shape the course itself, under the goal. */
  courseSettings?: ReactNode;
  aidControls?: AidControls;
  /** When the race starts, so the plan can show the time of day; null leaves it out. */
  startLocal?: string | null;
};

/** The goal, the course and a slider for every leg, for a previous effort or a new course alike. */
export function PlanEditor(props: Props) {
  const { name, track, legs, units, baseline, plan, onPlanChange, hasTimes, startLocal = null } = props;
  const [highlightedLegId, setHighlightedLegId] = useState<string | null>(null);
  const planned = useMemo(() => plannedLegs(legs, plan), [legs, plan]);
  const raceSec = finishSec(planned);
  const finishM = legs[legs.length - 1].endDistanceM;

  const gelsByLeg = useMemo(() => {
    const byLeg: Record<string, PlannedGel[]> = {};
    for (const gel of [...plan.gels].sort((a, b) => a.distanceM - b.distanceM)) {
      const { id } = legAtDistance(planned, gel.distanceM).leg;
      (byLeg[id] ??= []).push({ ...gel, clockSec: clockAtDistance(planned, gel.distanceM) });
    }
    return byLeg;
  }, [plan.gels, planned]);

  const setGels = (change: (gels: Gel[]) => Gel[]) => onPlanChange((current) => ({ ...current, gels: change(current.gels) }));
  const addGels = (distancesM: number[]) => setGels((gels) => [...gels, ...distancesM.map(newGel)]);

  function changeGel(changed: Gel) {
    const distanceM = Math.min(finishM, Math.max(legs[0].startDistanceM, changed.distanceM));
    setGels((gels) => gels.map((gel) => (gel.id === changed.id ? { ...changed, distanceM } : gel)));
  }

  function setNote(legId: string, note: string | null) {
    onPlanChange((current) => ({ ...current, notes: note == null ? without(current.notes, legId) : { ...current.notes, [legId]: note } }));
  }

  return (
    <>
      {hasTimes && (
        <RaceSheet name={name} planned={planned} raceSec={raceSec} notes={plan.notes} gelsByLeg={gelsByLeg} units={units} startLocal={startLocal} />
      )}
      <div className="sticky top-0 z-10 flex flex-col gap-2 border-b border-zinc-300 bg-(--background) pb-2 pt-2 sm:gap-3 sm:pt-3 print:hidden dark:border-zinc-700">
        <GoalBar
          startingPoint={props.startingPoint}
          typicalSec={props.typicalSec}
          planSec={hasTimes ? raceSec : null}
          goalSec={plan.goalSec}
          hasChanges={Object.keys(plan.changes).length > 0}
          onGoalChange={props.onGoalChange}
          onEvenOut={() => onPlanChange((current) => evenOutRest(legs, current))}
          onReset={() => onPlanChange((current) => ({ ...current, changes: {} }))}
        />
        <PlanCourse
          track={track}
          planned={planned}
          gels={plan.gels}
          raceSec={raceSec}
          units={units}
          highlightedLegId={highlightedLegId}
          onHoverLeg={setHighlightedLegId}
          onAddGel={hasTimes ? (distanceM) => addGels([distanceM]) : null}
        />
      </div>
      <div className="flex flex-col gap-2 border-b border-zinc-200 py-3 print:hidden dark:border-zinc-800">
        {props.courseSettings}
        {hasTimes && <GelBar planned={planned} gels={plan.gels} raceSec={raceSec} onAddGels={addGels} onRemoveAll={() => setGels(() => [])} />}
      </div>
      {hasTimes && (
        <>
          <div className="hidden grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,18rem)_9rem_11rem] gap-x-4 px-2 py-2 text-sm text-zinc-500 md:grid print:hidden">
            <span>Clock</span>
            <span>Leg</span>
            <span className="flex justify-between">
              <span>Slower</span>
              <span>{BASELINE_TEXT[baseline].name}</span>
              <span>Faster</span>
            </span>
            <span className="text-right">Planned</span>
          </div>
          <ol className="print:hidden">
            {planned.map((row) => (
              <PlanLegRow
                key={row.leg.id}
                row={row}
                raceSec={raceSec}
                units={units}
                baseline={baseline}
                startLocal={startLocal}
                isSetByHand={plan.changes[row.leg.id]?.isByHand ?? false}
                isHighlighted={row.leg.id === highlightedLegId}
                note={plan.notes[row.leg.id]}
                gels={gelsByLeg[row.leg.id] ?? []}
                aidControls={row.leg.kind === "aid" ? props.aidControls : undefined}
                onHover={setHighlightedLegId}
                onChange={(savedSec) =>
                  onPlanChange((current) => ({ ...current, changes: { ...current.changes, [row.leg.id]: { savedSec, isByHand: true } } }))
                }
                onReset={() => onPlanChange((current) => ({ ...current, changes: without(current.changes, row.leg.id) }))}
                onNoteChange={(note) => setNote(row.leg.id, note)}
                onAddGel={() => addGels([nextGelDistance(row.leg, plan.gels)])}
                onGelChange={changeGel}
                onGelRemove={(gelId) => setGels((gels) => gels.filter((gel) => gel.id !== gelId))}
              />
            ))}
            <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 px-2 py-3 font-medium md:grid-cols-[3.5rem_minmax(0,1fr)] md:gap-x-4">
              <span className="tabular-nums">
                {formatClock(raceSec, raceSec)}
                {startLocal && <span className="block whitespace-nowrap text-xs font-normal text-zinc-500">{formatTimeOfDay(startLocal, raceSec)}</span>}
              </span>
              <span>Finish</span>
            </li>
          </ol>
        </>
      )}
    </>
  );
}
