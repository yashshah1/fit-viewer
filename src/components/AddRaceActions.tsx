import { classMerge } from "@/lib/classMerge";
import { FileInputLabel } from "./FileInputLabel";

type Props = {
  onFiles: (files: File[]) => void;
  /** Absent while Strava isn't connected. */
  onCompareStrava?: () => void;
  /** Absent while a ghost is already running. */
  onStartGhost?: () => void;
  /** Short labels, for beside the races already being compared. */
  isCompact: boolean;
};

/** Outlined so they read as buttons; on narrow screens they share the row and shorten with an ellipsis, the title giving the full text. */
const ACTION_BUTTON =
  "min-w-0 max-w-full flex-1 truncate rounded-md border border-zinc-400 px-3 py-1.5 text-center font-medium text-zinc-800 hover:bg-zinc-100 sm:flex-none dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800";
const COMPACT_BUTTON = "flex-none border-zinc-300 px-2 py-1 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300";

/** The ways to pick something to compare the open race with. */
export function AddRaceActions({ onFiles, onCompareStrava, onStartGhost, isCompact }: Props) {
  const fileTitle = onCompareStrava || isCompact ? "Compare with files" : "Compare with other races";
  const className = classMerge(ACTION_BUTTON, isCompact && COMPACT_BUTTON);
  return (
    <div className={classMerge("flex items-center gap-2 text-sm", isCompact ? "shrink-0" : "flex-wrap")}>
      {isCompact && <span className="text-muted">Add</span>}
      {onCompareStrava && (
        <button type="button" onClick={onCompareStrava} title="Compare with Strava activities" className={className}>
          {isCompact ? "Strava" : "Compare with Strava activities"}
        </button>
      )}
      <FileInputLabel accept=".fit,.gpx" onFiles={onFiles} title={fileTitle} className={className}>
        {isCompact ? "Files" : fileTitle}
      </FileInputLabel>
      {onStartGhost && (
        <button type="button" onClick={onStartGhost} title="Race a ghost" className={className}>
          {isCompact ? "Ghost" : "Race a ghost"}
        </button>
      )}
    </div>
  );
}
