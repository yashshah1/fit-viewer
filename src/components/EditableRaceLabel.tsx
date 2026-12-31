"use client";

import { faPen } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useState } from "react";
import { RaceMarker, type RaceMark } from "./RaceMarker";

/** Long enough for a runner's name and a year, short enough for a table header. */
const MAX_LABEL_LENGTH = 24;

/**
 * A race's label with a pencil to change it. Labels come from dates, which say nothing when several runners
 * ran the same race. Clearing the field goes back to the automatic one.
 */
export function EditableRaceLabel({ race, onRename }: { race: RaceMark; onRename: (label: string) => void }) {
  const [isEditing, setIsEditing] = useState(false);
  if (!isEditing) {
    return (
      <span className="group inline-flex items-baseline gap-1.5">
        <RaceMarker race={race} />
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          aria-label={`Rename ${race.label}`}
          title="Rename"
          className="text-xs text-muted opacity-60 hover:text-zinc-900 hover:opacity-100 focus-visible:opacity-100 dark:hover:text-zinc-100"
        >
          <FontAwesomeIcon icon={faPen} />
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-baseline gap-2">
      <RaceMarker race={{ ...race, label: "" }} />
      <input
        autoFocus
        defaultValue={race.label}
        maxLength={MAX_LABEL_LENGTH}
        aria-label={`New label for ${race.label}`}
        onFocus={(event) => event.target.select()}
        onBlur={(event) => {
          const label = event.target.value.trim();
          // Unchanged, an automatic label stays automatic and can follow the races added later.
          if (label !== race.label) onRename(label);
          setIsEditing(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key !== "Escape") return;
          // Leaving the field applies what's in it, so put the label back first.
          event.currentTarget.value = race.label;
          event.currentTarget.blur();
        }}
        className="w-32 rounded-md border border-zinc-300 bg-transparent px-1.5 text-sm font-medium dark:border-zinc-700"
      />
    </span>
  );
}
