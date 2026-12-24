"use client";

import { useState, type FormEvent } from "react";
import { readAidDistances, type AidStation } from "@/lib/plan/coursePlan";
import type { TrackPoint } from "@/lib/track";
import { formatDistance, type Units } from "@/lib/units";

type Props = { course: TrackPoint[]; aidStations: AidStation[]; units: Units; onAdd: (distancesM: number[]) => void };

/** Takes the whole list at once, since that's how races publish their aid stations. */
export function AidStationInput({ course, aidStations, units, onAdd }: Props) {
  const [text, setText] = useState("");
  const [rejected, setRejected] = useState<string[]>([]);
  const lengthM = course[course.length - 1].distanceM - course[0].distanceM;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const read = readAidDistances(text, units, course, aidStations);
    if (read.distancesM.length > 0) onAdd(read.distancesM);
    setRejected(read.rejected);
    setText("");
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
      <label className="flex items-center gap-2">
        Aid stations at {units}
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          inputMode="text"
          placeholder="8.7, 19.6, 24.5"
          className="w-36 rounded-md sm:w-44 border border-zinc-300 bg-transparent px-2 py-1 tabular-nums dark:border-zinc-700"
        />
      </label>
      <button
        type="submit"
        disabled={text.trim() === ""}
        className="rounded-md border border-zinc-300 px-3 py-1 font-medium text-zinc-900 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
      >
        Add
      </button>
      {rejected.length > 0 && (
        <span role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t add {rejected.join(", ")}. Use distances inside the {formatDistance(lengthM, units, 1)} {units} course that aren&apos;t already
          listed.
        </span>
      )}
    </form>
  );
}
