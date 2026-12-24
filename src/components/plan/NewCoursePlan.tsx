"use client";

import { useMemo, useRef, useState } from "react";
import type { Position } from "@/lib/geo";
import { elevationChange } from "@/lib/analysis/elevation";
import type { CourseRoute } from "@/lib/course/parseCourseGpx";
import { atOfficialDistance, canPlaceAid, planCourse, roughFinishSec, type AidStation, type CoursePlan } from "@/lib/plan/coursePlan";
import { EMPTY_PLAN, movePlan, type RacePlan } from "@/lib/plan/racePlan";
import type { TrackPoint } from "@/lib/track";
import { formatDistance, METRES_PER_UNIT, type Units } from "@/lib/units";
import { fetchForecast, forecastAvailability, forecastSlowdown, forecastUrl, forecastWindow, type RaceForecast } from "@/lib/weather/raceForecast";
import { summarizeConditions } from "@/lib/weather/raceWeather";
import { AidStationInput } from "./AidStationInput";
import { PlanEditor } from "./PlanEditor";
import { RaceStartInput, type ForecastStatus } from "./RaceStartInput";

/** Long enough to fill bottles; the runner changes it per station. */
const DEFAULT_STOP_SEC = 120;
const MAX_STOP_SEC = 60 * 60;

type State = {
  aidStations: AidStation[];
  /** A wall time at the start line as "2026-08-15T07:00", or empty. */
  startLocal: string;
  forecast: RaceForecast | null;
  plan: RacePlan;
};

/** Everything that times the course before the runner's own changes. */
type CourseSettings = Pick<State, "aidStations" | "startLocal" | "forecast"> & { goalSec: number | null };

function coursePlan(course: TrackPoint[], { aidStations, startLocal, forecast, goalSec }: CourseSettings): CoursePlan {
  const targetSec = goalSec ?? roughFinishSec(course);
  const slowdownAt = forecast ? forecastSlowdown(forecast, forecastWindow(forecast, startLocal, targetSec, ...courseEnds(course)!)) : null;
  return planCourse(course, { goalSec: targetSec, aidStations, slowdownAt });
}

const settingsOf = ({ plan, ...settings }: State): CourseSettings => ({ ...settings, goalSec: plan.goalSec });

/** Null for a course without positions, which can't have a forecast. */
function courseEnds(course: TrackPoint[]): [start: Position, finish: Position] | null {
  const located = course.flatMap(({ lat, lon }) => (lat != null && lon != null ? [{ lat, lon }] : []));
  return located.length > 0 ? [located[0], located[located.length - 1]] : null;
}

const todayLocal = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60 * 1000).toISOString().slice(0, 10);
};

/** Plans a course the runner hasn't run: an even effort for the goal time stands in for a last time. */
export function NewCoursePlan({ course: route, units }: { course: CourseRoute; units: Units }) {
  const course = useMemo(() => atOfficialDistance(route).points, [route]);
  const [state, setState] = useState<State>({ aidStations: [], startLocal: "", forecast: null, plan: EMPTY_PLAN });
  const [forecastStatus, setForecastStatus] = useState<ForecastStatus>({ kind: "none" });
  /** The day last asked for, so a slow answer for an earlier choice is dropped. */
  const wantedRaceDate = useRef("");
  const { aidStations, startLocal, forecast, plan } = state;
  const { goalSec } = plan;
  // Dragging a slider changes the plan many times a second but never the course under it.
  const { legs, weatherCostSec } = useMemo(
    () => coursePlan(course, { aidStations, startLocal, forecast, goalSec }),
    [course, aidStations, startLocal, forecast, goalSec],
  );
  const conditions = useMemo(
    () => forecast && summarizeConditions(forecast, forecastWindow(forecast, startLocal, goalSec ?? roughFinishSec(course), ...courseEnds(course)!)),
    [course, forecast, startLocal, goalSec],
  );
  const { ascentM } = elevationChange(course);
  const hasElevation = course.some((point) => point.altitudeM != null);

  /** The goal, the aid stations and the weather all retime the whole course, so the runner's own changes move to the new legs. */
  function changeCourse(change: (state: State) => State) {
    setState((current) => {
      const next = change(current);
      return { ...next, plan: movePlan(next.plan, coursePlan(course, settingsOf(current)).legs, coursePlan(course, settingsOf(next)).legs) };
    });
  }

  async function changeStart(nextStart: string) {
    const raceDate = nextStart.slice(0, 10);
    const ends = courseEnds(course);
    const today = todayLocal();
    const isSameDay = raceDate === startLocal.slice(0, 10);
    changeCourse((current) => ({ ...current, startLocal: nextStart, forecast: isSameDay ? current.forecast : null }));
    // Another hour of the same day is already in the forecast that was loaded.
    if (isSameDay && forecast) return;
    wantedRaceDate.current = raceDate;
    if (!raceDate || !ends) return setForecastStatus({ kind: "none" });
    const availability = forecastAvailability(raceDate, today);
    if (availability.kind !== "open") return setForecastStatus(availability);
    setForecastStatus({ kind: "loading" });
    const loaded = await fetchForecast(forecastUrl(...ends, raceDate, today)).catch(() => null);
    if (wantedRaceDate.current !== raceDate) return;
    setForecastStatus({ kind: loaded ? "ready" : "failed" });
    changeCourse((current) => ({ ...current, forecast: loaded }));
  }

  const changeAidStations = (change: (aidStations: AidStation[]) => AidStation[]) =>
    changeCourse((current) => ({ ...current, aidStations: change(current.aidStations).sort((a, b) => a.distanceM - b.distanceM) }));

  function moveAidStation(id: string, distanceM: number) {
    const others = aidStations.filter((station) => station.id !== id);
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
      plan={plan}
      startLocal={startLocal || null}
      onPlanChange={(change) => setState((current) => ({ ...current, plan: change(current.plan) }))}
      onGoalChange={(goalSec) => changeCourse((current) => ({ ...current, plan: { ...current.plan, goalSec } }))}
      hasTimes={goalSec != null}
      courseSettings={
        <>
          {!hasElevation && (
            <p className="text-sm text-amber-700 dark:text-amber-400">This GPX has no elevation, so the plan can&apos;t slow you down for hills.</p>
          )}
          <AidStationInput
            course={course}
            aidStations={aidStations}
            units={units}
            onAdd={(distancesM) =>
              changeAidStations((stations) => [
                ...stations,
                ...distancesM.map((distanceM) => ({ id: crypto.randomUUID(), distanceM, stopSec: DEFAULT_STOP_SEC })),
              ])
            }
          />
          <RaceStartInput
            startLocal={startLocal}
            onStartChange={changeStart}
            status={forecastStatus}
            conditions={conditions}
            goalSec={goalSec}
            weatherCostSec={weatherCostSec}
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
