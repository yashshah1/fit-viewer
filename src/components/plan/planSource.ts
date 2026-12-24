import { useSyncExternalStore } from "react";
import type { PlanSource } from "@/lib/plan/readPlanFile";

/**
 * What's being planned, kept outside React so the review page can hand its race over before the Plan page
 * opens. That saves reading a Strava race twice, and it's the only way a dropped file can make the trip.
 */
let planSource: PlanSource | null = null;
const listeners = new Set<() => void>();

export const getPlanSource = () => planSource;

export function setPlanSource(source: PlanSource) {
  planSource = source;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const usePlanSource = () => useSyncExternalStore(subscribe, getPlanSource, () => null);
