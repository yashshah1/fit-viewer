"use client";

import { useMemo, useState } from "react";
import { withPick, type CourseChoice, type CoursePick } from "@/lib/course/fitCourse";
import {
  matchRoutes,
  newRaceEntrant,
  referenceCrop,
  withEntrant,
  type Entrant,
  type NewEntrant,
  type OwnLabels,
  type RaceEntrant,
  type SharedRouteMode,
} from "@/lib/compare/entrant";
import type { GhostPlan } from "@/lib/compare/ghost";
import { MAX_RACES } from "@/lib/compare/raceColors";
import { cropRace } from "@/lib/cropRace";
import { raceNameFromFile, type LoadedRace } from "@/lib/loadedRace";
import { parseTrackFile, TrackParseError } from "@/lib/parse/parseTrackFile";
import { fetchStravaRace, stravaLoadError, type LoadError } from "@/lib/strava/fetchRace";
import type { ReverseMode, RouteQuestion } from "./RouteQuestionPrompt";

type RacePick = { name: string; load: () => Promise<LoadedRace> };

const fileError = (error: unknown): LoadError => ({ message: error instanceof TrackParseError ? error.message : "Could not read this file." });

/**
 * What the open race is compared with. `loadedRace` is that race whole; the hook hands back `openRace`, which is
 * cropped while it's compared over just the stretch a shorter race shares with it.
 */
export function useEntrants(loadedRace: LoadedRace | null, onReconnectNeeded: (message: string) => void) {
  const [entrants, setEntrants] = useState<Entrant[]>([]);
  /** The entrant whose details are shown, where there's room for only one. */
  const [focusedId, setFocusedId] = useState<string | null>(null);
  /**
   * Races on another course that would fit reversed or cropped, waiting for the user to say whether they should.
   * Asked rather than assumed, so a wrong file isn't quietly flipped or trimmed.
   */
  const [questions, setQuestions] = useState<RouteQuestion[]>([]);
  const question = questions.at(0) ?? null;
  /** Why some of the last races picked couldn't be compared, such as an unreadable file. */
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [ownLabels, setOwnLabels] = useState<OwnLabels>({});

  const crop = referenceCrop(entrants);
  const focused = entrants.find(({ id }) => id === focusedId) ?? entrants.at(-1) ?? null;
  const isFull = entrants.length >= MAX_RACES - 1;
  const openRace = useMemo(() => loadedRace && (crop ? cropRace(loadedRace, crop) : loadedRace), [loadedRace, crop]);

  /** Adds entrants together, showing the last one's details. */
  function enter(entering: NewEntrant[]) {
    const last = entering.at(-1);
    if (!last) return;
    setEntrants((current) => entering.reduce(withEntrant, current));
    setFocusedId(last.id);
  }

  /** Races whose route matches go straight in; the user is asked about the others one at a time. */
  function addRaces(races: LoadedRace[]) {
    const matched = races.map((race) => ({ race, match: loadedRace ? matchRoutes(loadedRace.track, race.track) : ({ kind: "direct" } as const) }));
    enter(matched.filter(({ match }) => match.kind === "direct").map(({ race }) => newRaceEntrant(race)));
    const asked = matched.flatMap(({ race, match }) => (match.kind === "direct" ? [] : [{ race, ...match }]));
    setQuestions((current) => [...current, ...asked]);
  }

  /** Loads races together and adds those that could be read, saying what became of the rest. */
  async function addAll(picks: RacePick[], describeError: (error: unknown) => LoadError) {
    const room = MAX_RACES - 1 - entrants.length;
    const taken = picks.slice(0, room);
    const loads = await Promise.allSettled(taken.map(({ load }) => load()));
    const problems = loads.flatMap((load, index) => (load.status === "rejected" ? [{ name: taken[index].name, ...describeError(load.reason) }] : []));
    addRaces(loads.flatMap((load) => (load.status === "fulfilled" ? [load.value] : [])));
    const expired = problems.find(({ needsReconnect }) => needsReconnect);
    if (expired) onReconnectNeeded(expired.message);
    const messages = problems.filter(({ needsReconnect }) => !needsReconnect).map(({ name, message }) => (picks.length > 1 ? `${name}: ${message}` : message));
    if (picks.length > room) messages.push(`Only ${MAX_RACES} races fit at once, so ${picks.length - room} weren't added.`);
    setError(messages.join(" ") || null);
  }

  function addFiles(files: File[]) {
    return addAll(
      files.map((file) => ({
        name: file.name,
        load: async () => ({ ...parseTrackFile(file.name, await file.arrayBuffer()), name: raceNameFromFile(file.name) }),
      })),
      fileError,
    );
  }

  async function addStravaRaces(activities: { id: number; name: string }[]) {
    setIsLoading(true);
    await addAll(
      activities.map(({ id, name }) => ({
        name,
        load: async () => {
          const race = await fetchStravaRace(id);
          // The same race in other years shares a name, so the year tells them apart in the legend.
          return { ...race, name: `${race.name} (${new Date(race.startMs).getFullYear()})` };
        },
      })),
      stravaLoadError,
    );
    setIsLoading(false);
  }

  function answerQuestion(mode: ReverseMode | SharedRouteMode) {
    if (!question) return;
    if (question.kind === "reverse") enter([newRaceEntrant(question.race, { isReversed: mode === "reverse" })]);
    else enter([newRaceEntrant(question.race, { shared: { route: question.route, mode: mode as SharedRouteMode } })]);
    skipQuestion();
  }

  function skipQuestion() {
    setQuestions((current) => current.slice(1));
  }

  function updateRace(id: string, change: (entrant: RaceEntrant) => RaceEntrant) {
    setEntrants((current) => current.map((entrant) => (entrant.kind === "race" && entrant.id === id ? change(entrant) : entrant)));
  }

  /** Starts from the race as loaded, so the mode can be switched back and forth; a course picked for the old crop goes with it. */
  function setSharedRouteMode({ race, shared }: RaceEntrant, mode: SharedRouteMode) {
    if (shared) enter([newRaceEntrant(race, { shared: { ...shared, mode } })]);
  }

  function updateCourse(id: string, change: (choice: CourseChoice) => CourseChoice) {
    updateRace(id, (entrant) => ({ ...entrant, courseChoice: change(entrant.courseChoice) }));
  }

  async function pickCourse(id: string, pick: CoursePick | Promise<CoursePick>) {
    const picked = await pick;
    updateCourse(id, (choice) => withPick(choice, picked));
  }

  function remove(id: string) {
    setEntrants((current) => current.filter((entrant) => entrant.id !== id));
  }

  /** An empty label goes back to the automatic one. */
  function rename(id: string, label: string) {
    setOwnLabels((current) => ({ ...current, [id]: label }));
  }

  function clear() {
    setEntrants([]);
    setOwnLabels({});
    setQuestions([]);
    setError(null);
  }

  return {
    openRace,
    crop,
    entrants,
    focused,
    isFull,
    question,
    /** Nothing else is compared or waiting to be, so the open race could be cropped to match the one asked about. */
    isOnlyQuestion: entrants.length === 0 && questions.length === 1,
    error,
    isLoading,
    ownLabels,
    addFiles,
    addStravaRaces,
    answerQuestion,
    skipQuestion,
    setGhost: (plan: GhostPlan) => enter([{ kind: "ghost", id: "ghost", plan }]),
    setSharedRouteMode,
    updateCourse,
    pickCourse,
    focus: setFocusedId,
    remove,
    rename,
    clear,
  };
}
