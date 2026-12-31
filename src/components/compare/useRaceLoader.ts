"use client";

import { useRef, useState } from "react";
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
  /** The same ids, up to date between renders, so asking twice at once loads a race once. */
  const loadingIds = useRef(new Set<number>());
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
    for (const file of begin(files, loadingIds.current.size)) {
      try {
        addComparedRaces([{ ...parseTrackFile(file.name, await file.arrayBuffer()), name: raceNameFromFile(file.name) }]);
      } catch (caught) {
        report(file.name, { message: caught instanceof TrackParseError ? caught.message : "Could not read this file." });
      }
    }
  }

  async function addStravaRaces(picks: StravaPick[]) {
    const shownIds = new Set(getComparedRaces().map((race) => race.stravaActivityId));
    const wanted = picks.filter(({ id }) => !shownIds.has(id) && !loadingIds.current.has(id));
    // The page's own link lists races it already has, and following it mustn't clear away what went wrong.
    if (wanted.length === 0) return;
    const adding = begin(wanted, loadingIds.current.size);
    for (const { id } of adding) loadingIds.current.add(id);
    setLoadingStrava((current) => [...current, ...adding]);
    const addOne = async ({ id, name }: StravaPick) => {
      try {
        addComparedRaces([await takeTurn(() => fetchStravaRace(id))]);
      } catch (caught) {
        report(name, stravaLoadError(caught));
      }
      loadingIds.current.delete(id);
      setLoadingStrava((current) => current.filter((pick) => pick.id !== id));
    };
    await Promise.all(adding.map(addOne));
  }

  return { loadingStrava, problems, report, addFiles, addStravaRaces };
}
