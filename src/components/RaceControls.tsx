"use client";

import { OFFICIAL_DISTANCE_M, type DistanceMode, type RaceType } from "@/lib/analysis/analyzeRace";
import { formatKm } from "@/lib/format";

type Props = {
  raceType: RaceType;
  onRaceTypeChange: (raceType: RaceType) => void;
  distanceMode: DistanceMode;
  onDistanceModeChange: (distanceMode: DistanceMode) => void;
  watchDistanceM: number;
};

const RACE_TYPE_LABELS: Record<RaceType, string> = {
  "5k": "5k",
  "10k": "10k",
  half: "Half marathon",
  full: "Marathon",
  trail: "Trail / ultra",
};

export function RaceControls({ raceType, onRaceTypeChange, distanceMode, onDistanceModeChange, watchDistanceM }: Props) {
  // Trail races have no official distance to scale to.
  const distanceOptions: { mode: DistanceMode; label: string; distanceM: number }[] =
    raceType === "trail"
      ? []
      : [
          { mode: "watch", label: "Watch", distanceM: watchDistanceM },
          { mode: "official", label: "Official", distanceM: OFFICIAL_DISTANCE_M[raceType] },
        ];

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
      <label className="flex items-center gap-2">
        <span className="text-zinc-500">Race</span>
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

      {distanceOptions.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-zinc-500">Distance</span>
          <div role="radiogroup" className="flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-700">
            {distanceOptions.map(({ mode, label, distanceM }) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={distanceMode === mode}
                onClick={() => onDistanceModeChange(mode)}
                className={`rounded px-3 py-1 tabular-nums ${
                  distanceMode === mode ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                {label} · {formatKm(distanceM)} km
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
