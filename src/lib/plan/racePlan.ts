import { parseDuration } from "@/lib/format";
import type { PlanLeg } from "./planLegs";

/** Seconds saved against the previous effort; negative when the runner plans to take longer. */
export type LegChange = {
  savedSec: number;
  /** Set by the runner, so evening out the rest leaves it alone. */
  isByHand: boolean;
};

export type Gel = { id: string; distanceM: number; note: string };

export type RacePlan = {
  /** Null until the runner enters one. */
  goalSec: number | null;
  /** By leg id; a leg without a change is run as last time. */
  changes: Record<string, LegChange>;
  notes: Record<string, string>;
  gels: Gel[];
};

export const EMPTY_PLAN: RacePlan = { goalSec: null, changes: {}, notes: {}, gels: [] };

export type PlannedLeg = {
  leg: PlanLeg;
  savedSec: number;
  plannedSec: number;
  /** On the race clock, so time at earlier aid stations counts. */
  arriveSec: number;
};

/** A quarter faster over a whole climb is already more than one race's improvement. */
const MAX_CHANGE_SHARE = 0.25;

/** The most a leg can gain or lose. An aid station can be skipped altogether. */
export function maxChangeSec(leg: PlanLeg): number {
  return leg.kind === "aid" ? leg.durationSec : Math.ceil(leg.durationSec * MAX_CHANGE_SHARE);
}

export function plannedLegs(legs: PlanLeg[], plan: RacePlan): PlannedLeg[] {
  let clockSec = 0;
  return legs.map((leg) => {
    const savedSec = plan.changes[leg.id]?.savedSec ?? 0;
    const plannedSec = leg.durationSec - savedSec;
    const arriveSec = clockSec;
    clockSec += plannedSec;
    return { leg, savedSec, plannedSec, arriveSec };
  });
}

export const totalSec = (legs: PlanLeg[]): number => legs.reduce((sum, leg) => sum + leg.durationSec, 0);

export function finishSec(planned: PlannedLeg[]): number {
  return planned.reduce((sum, { plannedSec }) => sum + plannedSec, 0);
}

/**
 * Moves the running legs the runner hasn't set so the plan finishes on the goal, each by the same share of its
 * time. Aid stations stay put: a shorter stop is a decision, not something to run harder for.
 */
export function evenOutRest(legs: PlanLeg[], plan: RacePlan): RacePlan {
  if (plan.goalSec == null) return plan;
  const isFree = (leg: PlanLeg) => leg.kind !== "aid" && !plan.changes[leg.id]?.isByHand;
  const freeLegs = legs.filter(isFree);
  const keptChanges = Object.fromEntries(Object.entries(plan.changes).filter(([, change]) => change.isByHand));
  const keptSavedSec = Object.values(keptChanges).reduce((sum, change) => sum + change.savedSec, 0);
  const neededSec = totalSec(legs) - plan.goalSec - keptSavedSec;
  const share = Math.max(-MAX_CHANGE_SHARE, Math.min(MAX_CHANGE_SHARE, neededSec / totalSec(freeLegs)));

  // Rounding the running total instead of each leg keeps the sum exactly on the goal.
  let coveredSec = 0;
  const evened = freeLegs.map((leg) => {
    const savedBeforeSec = Math.round(coveredSec * share);
    coveredSec += leg.durationSec;
    return [leg.id, { savedSec: Math.round(coveredSec * share) - savedBeforeSec, isByHand: false }];
  });
  return { ...plan, changes: { ...keptChanges, ...Object.fromEntries(evened) } };
}

/** The leg a point on the course falls in; the finish line belongs to the last one. */
export function legAtDistance(planned: PlannedLeg[], distanceM: number): PlannedLeg {
  return planned.find(({ leg }) => distanceM < leg.endDistanceM) ?? planned[planned.length - 1];
}

/** The race clock on reaching a point on the course, taking each leg at a steady pace. */
export function clockAtDistance(planned: PlannedLeg[], distanceM: number): number {
  const { leg, arriveSec, plannedSec } = legAtDistance(planned, distanceM);
  if (leg.kind === "aid") return arriveSec;
  return arriveSec + plannedSec * ((distanceM - leg.startDistanceM) / (leg.endDistanceM - leg.startDistanceM));
}

function distanceAtClock(planned: PlannedLeg[], clockSec: number): number {
  const { leg, arriveSec, plannedSec } =
    planned.find((row) => clockSec < row.arriveSec + row.plannedSec) ?? planned[planned.length - 1];
  if (leg.kind === "aid") return leg.startDistanceM;
  return leg.startDistanceM + (leg.endDistanceM - leg.startDistanceM) * ((clockSec - arriveSec) / plannedSec);
}

/** A gel this close to the finish wouldn't be absorbed in time to help. */
const NO_GEL_BEFORE_FINISH_SEC = 20 * 60;

export function gelDistances(planned: PlannedLeg[], intervalSec: number): number[] {
  const lastGelSec = finishSec(planned) - NO_GEL_BEFORE_FINISH_SEC;
  const count = Math.max(0, Math.floor(lastGelSec / intervalSec));
  return Array.from({ length: count }, (_, index) => distanceAtClock(planned, (index + 1) * intervalSec));
}

/** The middle of the leg's widest stretch without a gel, so adding several spaces them out. */
export function nextGelDistance(leg: PlanLeg, gels: Gel[]): number {
  if (leg.kind === "aid") return leg.startDistanceM;
  const inLegM = gels
    .map((gel) => gel.distanceM)
    .filter((distanceM) => distanceM > leg.startDistanceM && distanceM < leg.endDistanceM)
    .sort((a, b) => a - b);
  const edgesM = [leg.startDistanceM, ...inLegM, leg.endDistanceM];
  const widest = edgesM.slice(1).reduce((best, _, index) => {
    const widthM = (at: number) => edgesM[at + 1] - edgesM[at];
    return widthM(index) > widthM(best) ? index : best;
  }, 0);
  return (edgesM[widest] + edgesM[widest + 1]) / 2;
}

/** The longest the plan goes without a gel, counting from the start and to the finish. */
export function longestGelGapSec(planned: PlannedLeg[], gels: Gel[]): number {
  const clocksSec = gels.map((gel) => clockAtDistance(planned, gel.distanceM)).sort((a, b) => a - b);
  const edgesSec = [0, ...clocksSec, finishSec(planned)];
  return Math.max(...edgesSec.slice(1).map((clockSec, index) => clockSec - edgesSec[index]));
}

/**
 * Reads a goal typed as "7:30:00" or just "7:30". Two parts could mean hours or minutes, so it takes
 * whichever is closer to the previous time. Null when it isn't a time.
 */
export function parseGoalTime(text: string, previousSec: number): number | null {
  const typedSec = parseDuration(text);
  if (!typedSec) return null;
  if (text.trim().split(":").length !== 2) return typedSec;
  const ratioGap = (sec: number) => Math.abs(Math.log(sec / previousSec));
  return ratioGap(typedSec * 60) < ratioGap(typedSec) ? typedSec * 60 : typedSec;
}

/** Positive while the plan is still slower than the goal. */
export const goalGapSec = (planSec: number, goalSec: number): number => planSec - goalSec;

/** Sliders move in steps of several seconds, so a plan rarely lands on the goal to the second. */
const ON_GOAL_SHARE = 0.001;

export const isOnGoal = (planSec: number, goalSec: number): boolean =>
  Math.abs(goalGapSec(planSec, goalSec)) <= goalSec * ON_GOAL_SHARE;

/**
 * Carries a plan over when its course is cut differently, such as after adding an aid station or changing the
 * goal. Each new leg keeps the share of time its stretch had gained, and each note stays with its place.
 */
export function movePlan(plan: RacePlan, from: PlanLeg[], to: PlanLeg[]): RacePlan {
  const wasOnGoal = plan.goalSec != null && finishSec(plannedLegs(from, plan)) === totalSec(from);
  const changes = Object.fromEntries(
    to
      .filter((leg) => leg.kind !== "aid")
      .flatMap((leg) => {
        const source = runningLegCovering(from, leg);
        const change = source && plan.changes[source.id];
        return change ? [[leg.id, { ...change, savedSec: Math.round((change.savedSec / source.durationSec) * leg.durationSec) }]] : [];
      }),
  );
  const notes: Record<string, string> = {};
  for (const leg of from) {
    const note = plan.notes[leg.id];
    const target = leg.kind === "aid" ? to.find(({ id }) => id === leg.id) : runningLegCovering(to, leg);
    if (note && target) notes[target.id] = notes[target.id] ? `${notes[target.id]}. ${note}` : note;
  }
  const moved = { ...plan, changes, notes };
  // Rounding each leg's share can lose a few seconds, which shouldn't take a finished plan off its goal.
  return wasOnGoal && Object.keys(changes).length > 0 ? evenOutRest(to, moved) : moved;
}

function runningLegCovering(legs: PlanLeg[], target: PlanLeg): PlanLeg | undefined {
  const overlapM = (leg: PlanLeg) =>
    Math.min(leg.endDistanceM, target.endDistanceM) - Math.max(leg.startDistanceM, target.startDistanceM);
  return legs.filter((leg) => leg.kind !== "aid").sort((a, b) => overlapM(b) - overlapM(a))[0];
}
