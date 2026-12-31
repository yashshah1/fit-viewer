import { faPause, faPlay } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { ReactNode } from "react";
import { REPLAY_SPEEDS } from "@/lib/compare/replay";
import { formatDuration } from "@/lib/format";
import type { useReplay } from "./useReplay";

type Props = {
  replay: ReturnType<typeof useReplay>;
  onToggle: () => void;
  /** Race time at the moment shown, counted from the start; null before the replay is started or the chart hovered. */
  shownSec: number | null;
  /** The order at that moment. */
  children: ReactNode;
};

/** Plays the race over the map, where the runners are. */
export function ReplayPanel({ replay, onToggle, shownSec, children }: Props) {
  const label = replay.isPlaying ? "Pause" : "Play";
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-floating-border bg-floating/95 px-2.5 py-1.5 text-xs shadow-sm">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onToggle} title={`${label} the race (Space)`} className="flex items-center gap-2 font-medium hover:underline">
          <FontAwesomeIcon icon={replay.isPlaying ? faPause : faPlay} className="w-3" />
          {shownSec == null ? "Play the race" : <span className="sr-only">{label}</span>}
        </button>
        {shownSec != null && <span className="min-w-12 font-semibold tabular-nums">{formatDuration(shownSec)}</span>}
        {replay.clockSec != null && (
          <>
            <select
              aria-label="Replay speed"
              value={replay.speed}
              onChange={(event) => replay.setSpeed(Number(event.target.value))}
              className="ml-auto rounded border border-zinc-300 bg-transparent px-1 py-0.5 dark:border-zinc-700"
            >
              {REPLAY_SPEEDS.map((speed) => (
                <option key={speed} value={speed}>
                  {speed}×
                </option>
              ))}
            </select>
            <button type="button" onClick={replay.stop} aria-label="Stop the replay" title="Stop the replay" className="text-muted hover:text-zinc-900 dark:hover:text-zinc-100">
              ✕
            </button>
          </>
        )}
      </div>
      {children}
    </div>
  );
}
