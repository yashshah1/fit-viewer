"use client";

import { useMemo, useState } from "react";
import { analyzeRace, detectRaceType } from "@/lib/analysis/analyzeRace";
import { formatDuration } from "@/lib/format";
import type { LoadedRace } from "@/lib/loadedRace";
import { planLegs } from "@/lib/plan/planLegs";
import { EMPTY_PLAN, totalSec, type RacePlan } from "@/lib/plan/racePlan";
import type { Units } from "@/lib/units";
import { PlanEditor } from "./PlanEditor";

/** Plans a course the runner has run, starting from their time on every leg. */
export function PreviousRacePlan({ race, units }: { race: LoadedRace; units: Units }) {
  const [plan, setPlan] = useState<RacePlan>(EMPTY_PLAN);
  // Trail races ignore the distance mode; road races are planned over their official distance.
  const analysis = useMemo(() => analyzeRace(race.track, detectRaceType(race.track), "official"), [race]);
  const legs = useMemo(() => planLegs(analysis), [analysis]);
  const lastSec = totalSec(legs);

  return (
    <PlanEditor
      name={race.name}
      track={analysis.measuredTrack}
      legs={legs}
      units={units}
      baseline="last-time"
      startingPoint={{ label: "Last time", value: formatDuration(lastSec) }}
      typicalSec={lastSec}
      plan={plan}
      onPlanChange={setPlan}
      onGoalChange={(goalSec) => setPlan((current) => ({ ...current, goalSec }))}
      hasTimes
    />
  );
}
