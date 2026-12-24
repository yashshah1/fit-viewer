import { formatDuration, formatHoursMinutes } from "@/lib/format";
import type { PlanLeg } from "@/lib/plan/planLegs";
import type { PlannedLeg } from "@/lib/plan/racePlan";
import { formatDistance, formatPace, paceInUnits, type Units } from "@/lib/units";

/** What a plan starts from: the runner's last time on this course, or an even effort on one they haven't run. */
export type Baseline = "last-time" | "even-effort";

export const BASELINE_TEXT: Record<Baseline, { name: string; unchanged: string; reset: string }> = {
  "last-time": { name: "Last time", unchanged: "Same as last time", reset: "Back to last time" },
  "even-effort": { name: "Even effort", unchanged: "Even effort", reset: "Back to even effort" },
};

const LONG_RACE_SEC = 2 * 3600;

/** Seconds are noise on an arrival time hours into a race. */
export const formatClock = (clockSec: number, raceSec: number): string =>
  raceSec > LONG_RACE_SEC ? formatHoursMinutes(clockSec) : formatDuration(clockSec);

/** The time of day at the course; `startLocal` is a "2026-08-15T07:00" wall time, so no time zone comes into it. */
export function formatTimeOfDay(startLocal: string, clockSec: number): string {
  const timeMs = Date.parse(`${startLocal}Z`) + clockSec * 1000;
  return new Date(timeMs).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

export const formatPlace = (distanceM: number, units: Units): string => `${units} ${formatDistance(distanceM, units, 1)}`;

export function formatLegPace({ leg, plannedSec }: PlannedLeg, units: Units): string {
  const paceSecPerKm = plannedSec / ((leg.endDistanceM - leg.startDistanceM) / 1000);
  return `${formatPace(paceInUnits(paceSecPerKm, units), units)}/${units}`;
}

export function legTitle(leg: PlanLeg, units: Units): string {
  if (leg.kind === "aid") return "Aid station";
  const length = `${formatDistance(leg.endDistanceM - leg.startDistanceM, units, 1)} ${units}`;
  return { climb: `${length} climb`, descent: `${length} descent`, rolling: `${length} rolling`, stretch: length }[leg.kind];
}

export function legDetail({ leg, arriveSec }: PlannedLeg, units: Units): string {
  const place = formatPlace(leg.startDistanceM, units);
  if (leg.kind === "aid") return `At ${place}`;
  const up = `up ${Math.round(leg.ascentM ?? 0)} m`;
  const down = `down ${Math.round(leg.descentM ?? 0)} m`;
  const start = arriveSec === 0 ? "the start" : place;
  return `From ${start}${{ climb: `, ${up}`, descent: `, ${down}`, rolling: `, ${up}, ${down}`, stretch: "" }[leg.kind]}`;
}

export function changeText(leg: PlanLeg, savedSec: number, baseline: Baseline): string {
  if (savedSec === 0) return BASELINE_TEXT[baseline].unchanged;
  const [less, more] = leg.kind === "aid" ? ["shorter", "longer"] : ["faster", "slower"];
  return `${formatDuration(savedSec)} ${savedSec > 0 ? less : more}`;
}
