"use client";

import { classMerge } from "@/lib/classMerge";
import type { SharedRoute } from "@/lib/compare/crop";

/** How to compare two races that share only part of their route: cropped to it, whole over just it, or as different courses. */
export type SharedRouteMode = "crop" | "shared" | "separate";

export type ModeOption<Mode extends string> = { mode: Mode; label: string };

/** The ways to compare two partly shared races, worded for which of them a crop would trim. */
export function sharedRouteModeOptions(route: SharedRoute, referenceName: string, otherName: string): ModeOption<SharedRouteMode>[] {
  const cropped = route.reference && route.comparison ? "both" : route.reference ? referenceName : otherName;
  return [
    { mode: "crop", label: `Crop ${cropped} to the shared stretch` },
    { mode: "shared", label: "Compare the shared stretch, keep both whole" },
    { mode: "separate", label: "Compare as different courses" },
  ];
}

/** A dropdown of comparison modes, shared by the prompt that first asks and the comparison row that switches later. */
export function ComparisonModeSelect<Mode extends string>({
  options,
  mode,
  onChange,
  label,
  className = "",
}: {
  options: ModeOption<Mode>[];
  mode: Mode;
  onChange: (mode: Mode) => void;
  label: string;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={mode}
      onChange={(event) => onChange(event.target.value as Mode)}
      className={classMerge("min-w-0 max-w-full rounded-md border px-2 py-1", className)}
    >
      {options.map((option) => (
        <option key={option.mode} value={option.mode}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
