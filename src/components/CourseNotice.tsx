"use client";

import { classMerge } from "@/lib/classMerge";
import { NOTICEABLE_SHORTFALL_M, type DistanceError } from "@/lib/course/courseSuggestion";
import { formatDistance, type Units } from "@/lib/units";
import { FileInputLabel } from "./FileInputLabel";

type Props = {
  units: Units;
  /** Why the watch's distance can't be trusted, or null when it's close enough not to ask. */
  distanceError: DistanceError | null;
  courseName: string | null;
  /** A library course this race looks like it ran, offered by name. */
  libraryCourseName: string | null;
  isCourseMode: boolean;
  /** Course left when the watch stopped; more than zero means the finish may have moved since the course was drawn. */
  shortOfFinishM: number;
  onFinishWhereRunStopped: () => void;
  /** Why the last course picked couldn't be used. */
  problem: string | null;
  isDismissed: boolean;
  onCourseFile: (file: File) => void;
  onUseLibraryCourse: () => void;
  onUseWatchDistance: () => void;
  onDismiss: () => void;
};

const ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 border-l-2 py-1 pl-3 text-sm";
const QUIET_TEXT = "text-zinc-600 dark:text-zinc-400";
const LINK = "underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100";
const PRIMARY_BUTTON =
  "rounded-md bg-zinc-900 px-3 py-1 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300";

/** Suggests correcting the watch's GPS distance with a course line, and confirms once it has. */
export function CourseNotice(props: Props) {
  const { units, distanceError, courseName, libraryCourseName, isCourseMode, shortOfFinishM, problem, isDismissed, onDismiss } = props;
  const { onCourseFile, onUseLibraryCourse, onUseWatchDistance, onFinishWhereRunStopped } = props;
  const isShortOfFinish = shortOfFinishM >= NOTICEABLE_SHORTFALL_M;

  if (problem) {
    return (
      <div role="alert" className={classMerge(ROW, "border-red-400 dark:border-red-500")}>
        <p className="text-red-700 dark:text-red-400">{problem}</p>
        <FileInputLabel accept=".gpx" onFile={onCourseFile} className={classMerge(QUIET_TEXT, LINK)}>
          Upload another course GPX
        </FileInputLabel>
        <DismissButton onDismiss={onDismiss} />
      </div>
    );
  }

  if (courseName && isCourseMode) {
    return (
      <div className={classMerge(ROW, "border-zinc-300 dark:border-zinc-700")}>
        <p className={classMerge(QUIET_TEXT, "max-w-prose")}>
          Distances follow <span className="font-medium text-zinc-900 dark:text-zinc-100">{courseName}</span>.
          {isShortOfFinish && (
            <span title="The course may have changed since it was drawn, or the watch stopped early">
              {" "}
              Your run ends {formatDistance(shortOfFinishM, units)} {units} short of its finish.
            </span>
          )}
        </p>
        {isShortOfFinish && (
          <button type="button" onClick={onFinishWhereRunStopped} className={classMerge(QUIET_TEXT, LINK)}>
            Finish where my watch stopped
          </button>
        )}
        <button type="button" onClick={onUseWatchDistance} className={classMerge(QUIET_TEXT, LINK)}>
          Use watch distance
        </button>
      </div>
    );
  }

  if (courseName || isDismissed || (!distanceError && !libraryCourseName)) return null;

  const markers = `${units === "km" ? "km" : "mile"} markers`;
  return (
    <div className={classMerge(ROW, "border-zinc-400 dark:border-zinc-500")}>
      {distanceError ? (
        <>
          <DistanceCorrection distanceError={distanceError} units={units} />
          <p className={classMerge(QUIET_TEXT, "max-w-prose")}>
            Your watch measured {formatDistance(Math.abs(distanceError.watchDistanceM - distanceError.officialDistanceM), units)}{" "}
            {units} {distanceError.watchDistanceM > distanceError.officialDistanceM ? "more" : "less"} than the course. Snap your run
            to the course line for splits that match the {markers}.
          </p>
        </>
      ) : (
        <p className={classMerge(QUIET_TEXT, "max-w-prose")}>
          This looks like the {libraryCourseName}. Snapping to its course lines splits up with the {markers}.
        </p>
      )}
      {libraryCourseName ? (
        <>
          <button type="button" onClick={onUseLibraryCourse} className={PRIMARY_BUTTON}>
            Snap to {libraryCourseName} course
          </button>
          <FileInputLabel accept=".gpx" onFile={onCourseFile} className={classMerge(QUIET_TEXT, LINK)}>
            Upload a course GPX
          </FileInputLabel>
        </>
      ) : (
        <FileInputLabel accept=".gpx" onFile={onCourseFile} className={PRIMARY_BUTTON}>
          Upload a course GPX
        </FileInputLabel>
      )}
      <DismissButton onDismiss={onDismiss} />
    </div>
  );
}

/** The numbers show the problem before the sentence explains it. */
function DistanceCorrection({ distanceError, units }: { distanceError: DistanceError; units: Units }) {
  return (
    <p className="flex items-baseline gap-2 tabular-nums">
      <s className="text-muted">
        {formatDistance(distanceError.watchDistanceM, units)} {units}
      </s>
      <span className="font-semibold">
        {formatDistance(distanceError.officialDistanceM, units)} {units}
      </span>
    </p>
  );
}

function DismissButton({ onDismiss }: { onDismiss: () => void }) {
  return (
    <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-muted hover:text-zinc-900 dark:hover:text-zinc-100">
      ✕
    </button>
  );
}
