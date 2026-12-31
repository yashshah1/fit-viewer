"use client";

import { useState } from "react";
import { limitConcurrency } from "@/lib/limitConcurrency";
import { raceNameFromFile } from "@/lib/loadedRace";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import { fetchStravaRace, stravaLoadError, type LoadError } from "@/lib/strava/fetchRace";
import { addComparedRaces, getComparedRaces, MAX_COMPARED_RACES } from "./comparedRaces";

const takeTurn = limitConcurrency(4);

export type StravaPick = { id: number; name: string };
/** Why one race couldn't be added. */
export type LoadProblem = LoadError & { name: string };

/** Adds races to the Compare page from files and Strava, one row at a time as each arrives. */
export function useRaceLoader() {
  const [loadingStrava, setLoadingStrava] = useState<StravaPick[]>([]);
  const [problems, setProblems] = useState<LoadProblem[]>([]);

  function report(name: string, error: LoadError) {
    setProblems((current) => [...current, { name, ...error }]);
  }

  /** The picks there's room for, once the last ones' problems have been cleared away. */
  function begin<Pick>(picks: Pick[], alreadyLoading: number): Pick[] {
    const room = Math.max(0, MAX_COMPARED_RACES - getComparedRaces().length - alreadyLoading);
    const leftOut = picks.length - room;
    setProblems(leftOut > 0 ? [{ name: "Too many races", message: `${MAX_COMPARED_RACES} fit at once, so ${leftOut} weren't added.` }] : []);
    return picks.slice(0, room);
  }

  async function addFiles(files: File[]) {
    for (const file of begin(files, loadingStrava.length)) {
      try {
        addComparedRaces([{ ...parseTrackFile(file.name, await file.arrayBuffer()), name: raceNameFromFile(file.name) }]);
      } catch (caught) {
        report(file.name, { message: caught instanceof TrackParseError ? caught.message : "Could not read this file." });
      }
    }
  }

  async function addStravaRaces(picks: StravaPick[]) {
    const busyIds = new Set([...getComparedRaces().map((race) => race.stravaActivityId), ...loadingStrava.map(({ id }) => id)]);
    const adding = begin(picks.filter(({ id }) => !busyIds.has(id)), loadingStrava.length);
    setLoadingStrava((current) => [...current, ...adding]);
    const addOne = async ({ id, name }: StravaPick) => {
      try {
        addComparedRaces([await takeTurn(() => fetchStravaRace(id))]);
      } catch (caught) {
        report(name, stravaLoadError(caught));
      }
      setLoadingStrava((current) => current.filter((pick) => pick.id !== id));
    };
    await Promise.all(adding.map(addOne));
  }

  return { loadingStrava, problems, report, addFiles, addStravaRaces };
}
