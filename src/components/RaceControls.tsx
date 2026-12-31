"use client";

import { OFFICIAL_DISTANCE_M, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import { classMerge } from "@/lib/classMerge";
import { formatDistance, type Units } from "@/lib/units";
import { FileInputLabel } from "./FileInputLabel";

type Props = {
  raceType: RaceType;
  onRaceTypeChange: (raceType: RaceType) => void;
  distanceMode: DistanceMode;
  onDistanceModeChange: (distanceMode: DistanceMode) => void;
  watchDistanceM: number;
  /** Overrides the race type's usual distance, as a beer mile's penalty laps do. */
  officialDistanceM?: number;
  /** The course line loaded for this race, or null until one is picked. */
  course: { name: string; distanceM: number } | null;
  onCourseFile: (file: File) => void;
  units: Units;
  onUnitsChange: (units: Units) => void;
};

export const RACE_TYPE_LABELS: Record<RaceType, string> = {
  "5k": "5k",
  "10k": "10k",
  half: "Half marathon",
  full: "Marathon",
  "track-5000": "Track 5000",
  "beer-mile": "Beer mile",
  trail: "Trail / ultra",
};

export function RaceControls({
  raceType,
  onRaceTypeChange,
  distanceMode,
  onDistanceModeChange,
  watchDistanceM,
  officialDistanceM,
  course,
  onCourseFile,
  units,
  onUnitsChange,
}: Props) {
  const distanceOptions: { mode: DistanceMode; label: string; distanceM: number; title?: string }[] = [
    { mode: "watch", label: "Watch", distanceM: watchDistanceM },
    // Trail races have no official distance to scale to.
    ...(raceType === "trail" ? [] : [{ mode: "official" as const, label: "Official", distanceM: officialDistanceM ?? OFFICIAL_DISTANCE_M[raceType] }]),
    ...(course ? [{ mode: "course" as const, label: "Course", distanceM: course.distanceM, title: course.name }] : []),
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-muted">Race</span>
        <select
          value={raceType}
          onChange={(event) => onRaceTypeChange(event.target.value as RaceType)}
          className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
        >
          {Object.entries(RACE_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-center gap-2">
        <span className="text-muted">Distance</span>
        <div role="radiogroup" className="flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-700">
          {distanceOptions.map(({ mode, label, distanceM, title }) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={distanceMode === mode}
              title={title}
              onClick={() => onDistanceModeChange(mode)}
              className={optionClassName(distanceMode === mode)}
            >
              {label} · {formatDistance(distanceM, units)} {units}
            </button>
          ))}
          {!course && (
            <FileInputLabel accept=".gpx" onFile={onCourseFile} className={optionClassName(false)}>
              Course
            </FileInputLabel>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-muted">Units</span>
        <SegmentedControl options={["km", "mi"] as const} value={units} onChange={onUnitsChange} />
      </div>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label = (option) => option,
}: {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  label?: (option: T) => string;
}) {
  return (
    <div role="radiogroup" className="flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-700">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={optionClassName(value === option)}
        >
          {label(option)}
        </button>
      ))}
    </div>
  );
}

function optionClassName(isSelected: boolean): string {
  return classMerge(
    "rounded px-3 py-1 tabular-nums",
    isSelected ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-400",
  );
}
