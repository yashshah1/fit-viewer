import type { ParsedRace } from "@/lib/track";

/** `stravaActivityId` lets a reload fetch the race again; a dropped file has none and is gone. */
export type LoadedRace = ParsedRace & { name: string; stravaActivityId?: number };

/** Tells a race from any other on the page; opening the same file twice gives the same one. */
export const raceId = (race: LoadedRace) => String(race.stravaActivityId ?? `${race.name}@${race.startMs}`);

export const raceNameFromFile = (fileName: string) => fileName.replace(/\.(fit|gpx)$/i, "");
