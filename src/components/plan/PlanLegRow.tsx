"use client";

import { faPlus, faRotateLeft, faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useState } from "react";
import { classMerge } from "@/lib/classMerge";
import { formatDuration } from "@/lib/format";
import { maxChangeSec, type Gel, type PlannedLeg } from "@/lib/plan/racePlan";
import { formatDistance, METRES_PER_UNIT, type Units } from "@/lib/units";
import { DraftInput } from "./DraftInput";
import { LegSlider } from "./LegSlider";
import { BASELINE_TEXT, changeText, formatClock, formatLegPace, legDetail, legTitle, formatTimeOfDay, type Baseline } from "./planText";

export type PlannedGel = Gel & { clockSec: number };

/** Edits to an aid station the runner placed; one found in a previous effort has a slider instead. */
export type AidControls = {
  onStopChange: (id: string, changeSec: number) => void;
  onMove: (id: string, distance: number) => void;
  onRemove: (id: string) => void;
};

const STOP_STEP_SEC = 30;

type Props = {
  row: PlannedLeg;
  raceSec: number;
  units: Units;
  baseline: Baseline;
  startLocal: string | null;
  aidControls?: AidControls;
  isSetByHand: boolean;
  isHighlighted: boolean;
  note: string | undefined;
  gels: PlannedGel[];
  onHover: (legId: string | null) => void;
  onChange: (savedSec: number) => void;
  onReset: () => void;
  onNoteChange: (note: string | null) => void;
  onAddGel: () => void;
  onGelChange: (gel: Gel) => void;
  onGelRemove: (gelId: string) => void;
};

export function PlanLegRow(props: Props) {
  const { row, raceSec, units, baseline, startLocal, aidControls, isSetByHand, isHighlighted, note, gels, onHover, onChange, onReset, onNoteChange, onAddGel } = props;
  const { leg, savedSec, plannedSec, arriveSec } = row;
  const isAid = leg.kind === "aid";
  const title = legTitle(leg, units);
  const change = changeText(leg, savedSec, baseline);

  return (
    <li
      onPointerEnter={() => onHover(leg.id)}
      onPointerLeave={() => onHover(null)}
      className={classMerge("border-b border-zinc-200 px-2 py-2.5 dark:border-zinc-800", isHighlighted && "bg-zinc-100 dark:bg-zinc-900")}
    >
      <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:gap-x-4 md:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,18rem)_9rem_11rem]">
        <span className="tabular-nums text-muted" title="Race clock when you get here">
          {formatClock(arriveSec, raceSec)}
          {startLocal && <span className="block whitespace-nowrap text-xs">{formatTimeOfDay(startLocal, arriveSec)}</span>}
        </span>
        <span className="min-w-0">
          <span className="block font-medium">{title}</span>
          {aidControls ? (
            <label className="flex items-center whitespace-nowrap text-sm text-muted">
              At {units}
              <DraftInput
                value={formatDistance(leg.startDistanceM, units, 1)}
                onCommit={(text) => aidControls.onMove(leg.id, Number(text))}
                inputMode="decimal"
                aria-label={`Where this aid station is, in ${units}`}
                className={classMerge(QUIET_INPUT, "w-16 tabular-nums")}
              />
            </label>
          ) : (
            <span className="block text-sm text-muted">{legDetail(row, units)}</span>
          )}
        </span>
        <span className="text-right tabular-nums md:order-1">
          <span className="block font-medium">
            {formatDuration(plannedSec)}
            {!isAid && <span className="ml-2 text-sm font-normal text-muted">{formatLegPace(row, units)}</span>}
          </span>
          <span
            className="block text-sm"
            style={{ color: savedSec === 0 ? "var(--chart-text)" : `var(${savedSec > 0 ? "--chart-series" : "--chart-series-2"})` }}
          >
            {aidControls ? "Stop" : change}
          </span>
        </span>
        <div className="col-span-2 col-start-1 md:col-span-1 md:col-start-auto">
          {aidControls ? (
            <StopStepper onStep={(changeSec) => aidControls.onStopChange(leg.id, changeSec)} />
          ) : (
            <LegSlider
              savedSec={savedSec}
              maxSec={maxChangeSec(leg)}
              label={`${title}, compared with ${BASELINE_TEXT[baseline].name.toLowerCase()}`}
              valueText={`${change}, ${formatDuration(plannedSec)}`}
              onChange={onChange}
            />
          )}
        </div>
        <span className="flex items-center justify-end gap-1 text-sm md:order-2">
          {isSetByHand && (
            <button type="button" onClick={onReset} title={BASELINE_TEXT[baseline].reset} aria-label={`${title}: ${BASELINE_TEXT[baseline].reset}`} className={ROW_BUTTON}>
              <FontAwesomeIcon icon={faRotateLeft} />
            </button>
          )}
          {aidControls && (
            <button type="button" onClick={() => aidControls.onRemove(leg.id)} title="Remove this aid station" aria-label="Remove this aid station" className={ROW_BUTTON}>
              <FontAwesomeIcon icon={faXmark} />
            </button>
          )}
          <button type="button" onClick={onAddGel} aria-label={`Add a gel on ${title}`} className={ROW_BUTTON}>
            <FontAwesomeIcon icon={faPlus} className="mr-1 text-xs" />
            Gel
          </button>
          {note == null && (
            <button type="button" onClick={() => onNoteChange("")} aria-label={`Add a note on ${title}`} className={ROW_BUTTON}>
              <FontAwesomeIcon icon={faPlus} className="mr-1 text-xs" />
              Note
            </button>
          )}
        </span>
      </div>
      {(note != null || gels.length > 0) && (
        <ul className="mt-1 flex flex-col gap-1 pl-16 text-sm md:pl-[4.5rem]">
          {note != null && (
            <li>
              <NoteInput note={note} onNoteChange={onNoteChange} label={`Note on ${title}`} />
            </li>
          )}
          {gels.map((gel) => (
            <GelLine key={gel.id} gel={gel} raceSec={raceSec} units={units} onChange={props.onGelChange} onRemove={props.onGelRemove} />
          ))}
        </ul>
      )}
    </li>
  );
}

const ROW_BUTTON = "whitespace-nowrap rounded-md px-2 py-1 text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800";
const QUIET_INPUT =
  "rounded-md border border-transparent bg-transparent px-2 py-0.5 hover:border-zinc-300 focus:border-zinc-400 focus:outline-none dark:hover:border-zinc-700";

/** A new course has no earlier stop to compare with, so its stops are set outright. */
function StopStepper({ onStep }: { onStep: (changeSec: number) => void }) {
  const button = "rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";
  return (
    <div className="flex justify-center gap-2">
      <button type="button" onClick={() => onStep(-STOP_STEP_SEC)} aria-label="Stop 30 seconds less" className={button}>
        − 30 s
      </button>
      <button type="button" onClick={() => onStep(STOP_STEP_SEC)} aria-label="Stop 30 seconds more" className={button}>
        + 30 s
      </button>
    </div>
  );
}

function NoteInput({ note, onNoteChange, label }: { note: string; onNoteChange: (note: string | null) => void; label: string }) {
  // Opening an empty note is a request to type one; a note already written shouldn't steal focus.
  const [isNew] = useState(note === "");
  return (
    <input
      autoFocus={isNew}
      value={note}
      aria-label={label}
      placeholder="Fill both bottles, poles out, keep it easy…"
      onChange={(event) => onNoteChange(event.target.value)}
      onBlur={() => note.trim() === "" && onNoteChange(null)}
      className={classMerge(QUIET_INPUT, "-ml-2 w-full")}
    />
  );
}

type GelLineProps = {
  gel: PlannedGel;
  raceSec: number;
  units: Units;
  onChange: (gel: Gel) => void;
  onRemove: (gelId: string) => void;
};

function GelLine({ gel: { clockSec, ...gel }, raceSec, units, onChange, onRemove }: GelLineProps) {
  function moveTo(text: string) {
    const distance = Number(text);
    if (text.trim() !== "" && Number.isFinite(distance)) onChange({ ...gel, distanceM: distance * METRES_PER_UNIT[units] });
  }

  return (
    <li className="flex flex-wrap items-center gap-x-2">
      <span aria-hidden className="h-3.5 w-1.5 shrink-0 rounded-full bg-(--chart-beer)" />
      <span className="shrink-0 tabular-nums">Gel at {formatClock(clockSec, raceSec)}</span>
      <label className="flex shrink-0 items-center text-muted">
        {units}
        <DraftInput
          value={formatDistance(gel.distanceM, units, 1)}
          onCommit={moveTo}
          inputMode="decimal"
          aria-label={`Where to take this gel, in ${units}`}
          className={classMerge(QUIET_INPUT, "w-16 tabular-nums")}
        />
      </label>
      <input
        value={gel.note}
        aria-label="Note on this gel"
        placeholder="Which one, with water, caffeine…"
        onChange={(event) => onChange({ ...gel, note: event.target.value })}
        className={classMerge(QUIET_INPUT, "order-last -ml-2 min-w-0 basis-full sm:order-none sm:ml-0 sm:flex-1 sm:basis-0")}
      />
      <button type="button" onClick={() => onRemove(gel.id)} aria-label="Remove this gel" className={classMerge(ROW_BUTTON, "ml-auto")}>
        <FontAwesomeIcon icon={faXmark} />
      </button>
    </li>
  );
}
