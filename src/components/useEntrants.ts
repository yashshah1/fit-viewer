"use client";

import { useMemo, useState } from "react";
import { withPick, type CourseChoice, type CoursePick } from "@/lib/course/fitCourse";
import {
  matchRoutes,
  raceEntrant,
  referenceCrop,
  type Entrant,
  type RaceEntrant,
  type SharedRouteMode,
} from "@/lib/compare/entrant";
import type { GhostPlan } from "@/lib/compare/ghost";
import { RACE_COLOR_VARS } from "@/lib/compare/raceColors";
import { cropRace } from "@/lib/cropRace";
import { raceNameFromFile, type LoadedRace } from "@/lib/loadedRace";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import { fetchStravaRace, stravaLoadError } from "@/lib/strava/fetchRace";
import type { ReverseMode, RouteQuestion } from "./RouteQuestionPrompt";

const ENTRANT_COLOR_VAR = RACE_COLOR_VARS[1];

/**
 * What the open race is compared with. `loadedRace` is that race whole; the hook hands back `openRace`, which is
 * cropped while it's compared over just the stretch a shorter race shares with it.
 */
export function useEntrants(loadedRace: LoadedRace | null, onReconnectNeeded: (message: string) => void) {
  const [entrants, setEntrants] = useState<Entrant[]>([]);
  /**
   * A race on another course that would fit reversed or cropped, waiting for the user to say whether it should.
   * Asked rather than assumed, so a wrong file isn't quietly flipped or trimmed.
   */
  const [question, setQuestion] = useState<RouteQuestion | null>(null);
  /** Why the last race picked couldn't be compared, such as an unreadable file. */
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const crop = referenceCrop(entrants);
  const openRace = useMemo(() => loadedRace && (crop ? cropRace(loadedRace, crop) : loadedRace), [loadedRace, crop]);

  function enter(entrant: Entrant) {
    setEntrants([entrant]);
    setQuestion(null);
    setError(null);
  }

  function addRace(race: LoadedRace) {
    const match = loadedRace ? matchRoutes(loadedRace.track, race.track) : ({ kind: "direct" } as const);
    if (match.kind === "direct") {
      enter(raceEntrant(race, ENTRANT_COLOR_VAR));
      return;
    }
    setQuestion({ race, ...match });
    setError(null);
  }

  function answerQuestion(mode: ReverseMode | SharedRouteMode) {
    if (!question) return;
    if (question.kind === "reverse") enter(raceEntrant(question.race, ENTRANT_COLOR_VAR, { isReversed: mode === "reverse" }));
    else enter(raceEntrant(question.race, ENTRANT_COLOR_VAR, { shared: { route: question.route, mode: mode as SharedRouteMode } }));
  }

  async function addFile(file: File) {
    try {
      addRace({ ...parseTrackFile(file.name, await file.arrayBuffer()), name: raceNameFromFile(file.name) });
    } catch (caught) {
      setError(caught instanceof TrackParseError ? caught.message : "Could not read this file.");
    }
  }

  async function addStravaRace(activityId: number) {
    setIsLoading(true);
    try {
      const race = await fetchStravaRace(activityId);
      // The same race in other years shares a name, so the year tells them apart in the legend.
      addRace({ ...race, name: `${race.name} (${new Date(race.startMs).getFullYear()})` });
    } catch (caught) {
      const { message, needsReconnect } = stravaLoadError(caught);
      if (needsReconnect) onReconnectNeeded(message);
      else setError(message);
    } finally {
      setIsLoading(false);
    }
  }

  function updateRace(id: string, change: (entrant: RaceEntrant) => RaceEntrant) {
    setEntrants((current) => current.map((entrant) => (entrant.kind === "race" && entrant.id === id ? change(entrant) : entrant)));
  }

  /** Starts from the race as loaded, so the mode can be switched back and forth; a course picked for the old crop goes with it. */
  function setSharedRouteMode({ race, colorVar, shared }: RaceEntrant, mode: SharedRouteMode) {
    if (shared) enter(raceEntrant(race, colorVar, { shared: { ...shared, mode } }));
  }

  function updateCourse(id: string, change: (choice: CourseChoice) => CourseChoice) {
    updateRace(id, (entrant) => ({ ...entrant, courseChoice: change(entrant.courseChoice) }));
  }

  async function pickCourse(id: string, pick: CoursePick | Promise<CoursePick>) {
    const picked = await pick;
    updateCourse(id, (choice) => withPick(choice, picked));
  }

  function clear() {
    setEntrants([]);
    setQuestion(null);
    setError(null);
  }

  return {
    openRace,
    crop,
    entrants,
    question,
    error,
    isLoading,
    addFile,
    addStravaRace,
    answerQuestion,
    setGhost: (plan: GhostPlan) => enter({ kind: "ghost", id: "ghost", colorVar: ENTRANT_COLOR_VAR, plan }),
    setSharedRouteMode,
    updateCourse,
    pickCourse,
    clear,
  };
}
