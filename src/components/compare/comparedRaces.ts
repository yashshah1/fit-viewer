import { useSyncExternalStore } from "react";
import { raceId, type LoadedRace } from "@/lib/loadedRace";

/** Each Strava activity costs three of its 100 reads per 15 minutes, so this leaves room to do something else as well. */
export const MAX_COMPARED_RACES = 20;

const NO_RACES: LoadedRace[] = [];

/**
 * The races on the Compare page, kept outside React so Review can hand its races over before the page opens,
 * which is the only way a dropped file can make the trip.
 */
let comparedRaces = NO_RACES;
const listeners = new Set<() => void>();

export const getComparedRaces = () => comparedRaces;

/** Races already there are left as they are, and any past the limit are left out. */
export function addComparedRaces(races: LoadedRace[]) {
  const known = new Set(comparedRaces.map(raceId));
  update([...comparedRaces, ...races.filter((race) => !known.has(raceId(race)))].slice(0, MAX_COMPARED_RACES));
}

export function removeComparedRace(id: string) {
  update(comparedRaces.filter((race) => raceId(race) !== id));
}

export function clearComparedRaces() {
  update(NO_RACES);
}

function update(races: LoadedRace[]) {
  comparedRaces = races;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useComparedRaces = () => useSyncExternalStore(subscribe, getComparedRaces, () => NO_RACES);
