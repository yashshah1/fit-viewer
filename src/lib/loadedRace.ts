import type { ParsedRace } from "@/lib/track";

/** `stravaActivityId` lets a reload fetch the race again; a dropped file has none and is gone. */
export type LoadedRace = ParsedRace & { name: string; stravaActivityId?: number };

/** Tells a race from any other on the page; opening the same file twice gives the same one. */
export const raceId = (race: LoadedRace) => String(race.stravaActivityId ?? `${race.name}@${race.startMs}`);

/** The same Strava race in other years shares a name, so beside another race it's named with its year. */
export function nameBesideOthers({ name, startMs, stravaActivityId }: LoadedRace): string {
  return stravaActivityId ? `${name} (${new Date(startMs).getFullYear()})` : name;
}

export const raceNameFromFile = (fileName: string) => fileName.replace(/\.(fit|gpx)$/i, "");
