"use client";

import { useState, type ReactNode } from "react";
import type { DistanceRange } from "@/lib/analysis/selection";
import type { RouteMatch, RouteMode } from "@/lib/compare/entrant";
import { nameBesideOthers, type LoadedRace } from "@/lib/loadedRace";
import { formatDistance, type Units } from "@/lib/units";
import { ComparisonModeSelect, sharedRouteModeOptions, type ModeOption } from "./ComparisonModeSelect";

/** A race on another course that would fit this one run the other way round, or that shares part of its route. */
export type RouteQuestion = { race: LoadedRace } & Exclude<RouteMatch, { kind: "direct" }>;

const REVERSE_MODE_OPTIONS: ModeOption<RouteMode>[] = [
  { mode: "reverse", label: "Compare it reversed" },
  { mode: "separate", label: "Compare as different courses" },
];

/**
 * Asks how to compare a race on another course that would fit reversed, or shares part of the route, rather
 * than choosing unasked. The first option is picked to start with; a shared route's mode can be changed later.
 */
export function RouteQuestionPrompt({
  question,
  referenceName,
  isOnlyEntrant,
  units,
  onChoose,
  onSkip,
}: {
  question: RouteQuestion;
  referenceName: string;
  /** Nothing else is being compared, so this race can be cropped to match. */
  isOnlyEntrant: boolean;
  units: Units;
  onChoose: (mode: RouteMode) => void;
  /** Leaves this race out. */
  onSkip: () => void;
}) {
  const raceName = nameBesideOthers(question.race);
  const options: ModeOption<RouteMode>[] =
    question.kind === "reverse" ? REVERSE_MODE_OPTIONS : sharedRouteModeOptions(question.route, referenceName, raceName, isOnlyEntrant);
  const [mode, setMode] = useState(options[0].mode);
  let message: ReactNode;
  if (question.kind === "reverse") {
    message = (
      <>
        {raceName} doesn&apos;t match this course, but it looks like the same route run the other way round.{" "}
        <span className="font-semibold">How should they be compared?</span>
      </>
    );
  } else {
    const { reference, comparison, shared } = question.route;
    const stretch = (range: DistanceRange) =>
      `${formatDistance(range.startDistanceM, units)}–${formatDistance(range.endDistanceM, units)} ${units}`;
    if (reference && comparison) {
      const sharedM = Math.min(reference.endDistanceM - reference.startDistanceM, comparison.endDistanceM - comparison.startDistanceM);
      message = (
        <>
          {referenceName} and {raceName} share {formatDistance(sharedM, units)} {units} of the same route, from{" "}
          {stretch(reference)} of {referenceName} and {stretch(comparison)} of {raceName}.{" "}
          <span className="font-semibold">How should they be compared?</span>
        </>
      );
    } else {
      const [shorterName, longerName, range] = comparison ? [referenceName, raceName, shared.comparison] : [raceName, referenceName, shared.reference];
      message = (
        <>
          {shorterName} looks like part of {longerName}: it covers {stretch(range)} of it.{" "}
          <span className="font-semibold">How should they be compared?</span>
        </>
      );
    }
  }
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <p className="min-w-0 flex-1 basis-64">{message}</p>
      <div className="flex min-w-0 flex-wrap gap-2">
        <ComparisonModeSelect
          options={options}
          mode={mode}
          onChange={setMode}
          label="How to compare"
          className="border-amber-400 bg-white dark:border-amber-600 dark:bg-amber-950"
        />
        <button
          type="button"
          onClick={() => onChoose(mode)}
          className="rounded-md bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
        >
          Compare
        </button>
        <button type="button" onClick={onSkip} className="px-1 underline underline-offset-2">
          Skip
        </button>
      </div>
    </div>
  );
}
