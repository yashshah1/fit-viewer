"use client";

import { useMemo, useState } from "react";
import { elevationChange } from "@/lib/analysis/elevation";
import type { CourseRoute } from "@/lib/course/parseCourseGpx";
import { atOfficialDistance, canPlaceAid, planCourse, roughFinishSec, type AidStation, type CoursePlan } from "@/lib/plan/coursePlan";
import { EMPTY_PLAN, movePlan, type RacePlan } from "@/lib/plan/racePlan";
import type { TrackPoint } from "@/lib/track";
import { formatDistance, METRES_PER_UNIT, type Units } from "@/lib/units";
import { AidStationInput } from "./AidStationInput";
import { PlanEditor } from "./PlanEditor";

/** Long enough to fill bottles; the runner changes it per station. */
const DEFAULT_STOP_SEC = 120;
const MAX_STOP_SEC = 60 * 60;

type State = { aidStations: AidStation[]; plan: RacePlan };

const coursePlan = (course: TrackPoint[], { aidStations, plan }: State): CoursePlan =>
  planCourse(course, { goalSec: plan.goalSec ?? roughFinishSec(course), aidStations, slowdownAt: null });

/** Plans a course the runner hasn't run: an even effort for the goal time stands in for a last time. */
export function NewCoursePlan({ course: route, units }: { course: CourseRoute; units: Units }) {
  const course = useMemo(() => atOfficialDistance(route).points, [route]);
  const [state, setState] = useState<State>({ aidStations: [], plan: EMPTY_PLAN });
  const { legs } = useMemo(() => coursePlan(course, state), [course, state]);
  const { ascentM } = elevationChange(course);
  const hasElevation = course.some((point) => point.altitudeM != null);

  /** The goal and the aid stations both retime the whole course, so the runner's own changes move to the new legs. */
  function changeCourse(change: (state: State) => State) {
    setState((current) => {
      const next = change(current);
      return { ...next, plan: movePlan(next.plan, coursePlan(course, current).legs, coursePlan(course, next).legs) };
    });
  }

  const changeAidStations = (change: (aidStations: AidStation[]) => AidStation[]) =>
    changeCourse((current) => ({ ...current, aidStations: change(current.aidStations).sort((a, b) => a.distanceM - b.distanceM) }));

  function moveAidStation(id: string, distanceM: number) {
    const others = state.aidStations.filter((station) => station.id !== id);
    if (!canPlaceAid(distanceM, course, others)) return;
    changeAidStations((stations) => stations.map((station) => (station.id === id ? { ...station, distanceM } : station)));
  }

  return (
    <PlanEditor
      name={route.name}
      track={course}
      legs={legs}
      units={units}
      baseline="even-effort"
      startingPoint={{
        label: hasElevation ? `Course, up ${Math.round(ascentM)} m` : "Course",
        value: `${formatDistance(course[course.length - 1].distanceM, units, 1)} ${units}`,
      }}
      typicalSec={roughFinishSec(course)}
      plan={state.plan}
      onPlanChange={(change) => setState((current) => ({ ...current, plan: change(current.plan) }))}
      onGoalChange={(goalSec) => changeCourse((current) => ({ ...current, plan: { ...current.plan, goalSec } }))}
      hasTimes={state.plan.goalSec != null}
      courseSettings={
        <>
          {!hasElevation && (
            <p className="text-sm text-amber-700 dark:text-amber-400">This GPX has no elevation, so the plan can&apos;t slow you down for hills.</p>
          )}
          <AidStationInput
            course={course}
            aidStations={state.aidStations}
            units={units}
            onAdd={(distancesM) =>
              changeAidStations((stations) => [
                ...stations,
                ...distancesM.map((distanceM) => ({ id: crypto.randomUUID(), distanceM, stopSec: DEFAULT_STOP_SEC })),
              ])
            }
          />
        </>
      }
      aidControls={{
        onStopChange: (id, changeSec) =>
          changeAidStations((stations) =>
            stations.map((station) =>
              station.id === id ? { ...station, stopSec: Math.min(MAX_STOP_SEC, Math.max(0, station.stopSec + changeSec)) } : station,
            ),
          ),
        onMove: (id, distance) => moveAidStation(id, distance * METRES_PER_UNIT[units]),
        onRemove: (id) => changeAidStations((stations) => stations.filter((station) => station.id !== id)),
      }}
    />
  );
}
