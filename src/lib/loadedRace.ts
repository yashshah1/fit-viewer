import type { ParsedRace } from "@/lib/track";

/** `stravaActivityId` lets a reload fetch the race again; a dropped file has none and is gone. */
export type LoadedRace = ParsedRace & { name: string; stravaActivityId?: number };

export const raceNameFromFile = (fileName: string) => fileName.replace(/\.(fit|gpx)$/i, "");
