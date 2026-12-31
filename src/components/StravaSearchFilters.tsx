"use client";

import { useState, type ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";
import { parseDuration } from "@/lib/format";
import type { ActivityFilters } from "@/lib/strava/types";
import { METRES_PER_UNIT, type Units } from "@/lib/units";
import { sportTypeLabel } from "./StravaSearchTable";

const RUNNING_SPORT_TYPES = ["Run", "TrailRun", "VirtualRun"];

/** What the filter controls hold; distances are typed in the viewer's units. */
export type FilterInputs = {
  name: string;
  /** Null until the user picks, meaning the running types present. */
  sportTypes: string[] | null;
  minDistance: string;
  maxDistance: string;
  minDurationSec?: number;
  maxDurationSec?: number;
  racesOnly: boolean;
};

export const NO_FILTER_INPUTS: FilterInputs = { name: "", sportTypes: null, minDistance: "", maxDistance: "", racesOnly: false };

type Props = {
  inputs: FilterInputs;
  onChange: (inputs: FilterInputs) => void;
  presentSportTypes: string[];
  units: Units;
};

function selectedSportTypes(inputs: FilterInputs, presentSportTypes: string[]): string[] {
  return inputs.sportTypes ?? presentSportTypes.filter((sportType) => RUNNING_SPORT_TYPES.includes(sportType));
}

export function toActivityFilters(inputs: FilterInputs, presentSportTypes: string[], units: Units): ActivityFilters {
  return {
    name: inputs.name,
    sportTypes: selectedSportTypes(inputs, presentSportTypes),
    minDistanceM: distanceInMetres(inputs.minDistance, units),
    maxDistanceM: distanceInMetres(inputs.maxDistance, units),
    minDurationSec: inputs.minDurationSec,
    maxDurationSec: inputs.maxDurationSec,
    racesOnly: inputs.racesOnly,
  };
}

export function StravaSearchFilters({ inputs, onChange, presentSportTypes, units }: Props) {
  const selected = selectedSportTypes(inputs, presentSportTypes);
  const toggleSportType = (sportType: string) =>
    onChange({
      ...inputs,
      sportTypes: selected.includes(sportType) ? selected.filter((type) => type !== sportType) : [...selected, sportType],
    });

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <input
          type="search"
          value={inputs.name}
          onChange={(event) => onChange({ ...inputs, name: event.target.value })}
          placeholder="Search names"
          aria-label="Search activity names"
          className={classMerge(INPUT_CLASS_NAME, "w-full sm:w-56")}
        />
        <RangeField label={`Distance ${units}`}>
          <NumberInput label={`Minimum distance in ${units}`} value={inputs.minDistance} onChange={(minDistance) => onChange({ ...inputs, minDistance })} />
          <NumberInput label={`Maximum distance in ${units}`} value={inputs.maxDistance} onChange={(maxDistance) => onChange({ ...inputs, maxDistance })} />
        </RangeField>
        <RangeField label="Time">
          <DurationInput label="Minimum elapsed time" onCommit={(minDurationSec) => onChange({ ...inputs, minDurationSec })} />
          <DurationInput label="Maximum elapsed time" onCommit={(maxDurationSec) => onChange({ ...inputs, maxDurationSec })} />
        </RangeField>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={inputs.racesOnly} onChange={(event) => onChange({ ...inputs, racesOnly: event.target.checked })} className="accent-orange-600" />
          Races only
        </label>
      </div>
      {presentSportTypes.length > 1 && (
        <div role="group" aria-label="Activity types" className="flex flex-wrap gap-1.5">
          {presentSportTypes.map((sportType) => (
            <button
              key={sportType}
              type="button"
              aria-pressed={selected.includes(sportType)}
              onClick={() => toggleSportType(sportType)}
              className={classMerge(
                "rounded-full border px-3 py-0.5",
                selected.includes(sportType)
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                  : "border-zinc-300 text-zinc-600 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-400",
              )}
            >
              {sportTypeLabel(sportType)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const INPUT_CLASS_NAME = "rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700";

function RangeField({ label, children }: { label: string; children: [ReactNode, ReactNode] }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted">{label}</span>
      {children[0]}
      <span className="text-zinc-400">–</span>
      {children[1]}
    </div>
  );
}

function NumberInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="number"
      min={0}
      step="any"
      inputMode="decimal"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      className={classMerge(INPUT_CLASS_NAME, "w-20 tabular-nums")}
    />
  );
}

/** Applies on blur or Enter, so the list doesn't jump around while "1:3" is on its way to "1:30". */
function DurationInput({ label, onCommit }: { label: string; onCommit: (durationSec: number | undefined) => void }) {
  const [text, setText] = useState("");
  const [isInvalid, setIsInvalid] = useState(false);

  function commit() {
    const durationSec = text.trim() === "" ? undefined : parseHoursMinutes(text);
    setIsInvalid(durationSec === null);
    onCommit(durationSec ?? undefined);
  }

  return (
    <input
      type="text"
      inputMode="numeric"
      placeholder="h:mm"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && commit()}
      aria-label={label}
      aria-invalid={isInvalid}
      title="h:mm or h:mm:ss"
      className={classMerge(INPUT_CLASS_NAME, "w-20 tabular-nums aria-invalid:border-red-500")}
    />
  );
}

/** People type race times from the hour down, so "1:30" is an hour and a half and "2" is two hours. */
function parseHoursMinutes(text: string): number | null {
  const missingParts = 3 - text.trim().split(":").length;
  return missingParts < 0 ? null : parseDuration(text.trim() + ":00".repeat(missingParts));
}

function distanceInMetres(text: string, units: Units): number | undefined {
  const distance = Number.parseFloat(text);
  return Number.isFinite(distance) ? distance * METRES_PER_UNIT[units] : undefined;
}
