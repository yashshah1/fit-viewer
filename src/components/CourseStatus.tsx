"use client";

import { faRoute } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { classMerge } from "@/lib/classMerge";
import { NOTICEABLE_SHORTFALL_M, type DistanceError } from "@/lib/course/courseSuggestion";
import { formatDistance, type Units } from "@/lib/units";
import { FileInputLabel } from "./FileInputLabel";

type Props = {
  units: Units;
  /** The course the race is measured along, or null while it's on the watch's distance. */
  courseName: string | null;
  /** A library course this race looks like it ran, offered by name. */
  libraryCourseName: string | null;
  distanceError: DistanceError | null;
  /** Course left when the watch stopped. */
  shortOfFinishM: number;
  /** Why the last course picked couldn't be used. */
  problem: string | null;
  onCourseFile: (file: File) => void;
  onUseLibraryCourse: () => void;
  onUseWatchDistance: () => void;
  onFinishWhereRunStopped: () => void;
  onClearProblem: () => void;
};

const QUIET = "text-zinc-500 dark:text-zinc-400";
const LINK = classMerge(QUIET, "underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100");
/** Outlined like the comparison's other actions, so an offer in each row doesn't outweigh the times beside it. */
const SNAP_BUTTON =
  "rounded-md border border-zinc-400 px-2 py-0.5 font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-500 dark:text-zinc-100 dark:hover:bg-zinc-800";

/**
 * One race's course in a cell of the comparison rows: what it's measured along and the one thing to do
 * about it. `CourseNotice` explains the same choices at length when a race is shown alone.
 */
export function CourseStatus(props: Props) {
  const { units, courseName, libraryCourseName, distanceError, shortOfFinishM, problem } = props;
  const { onCourseFile, onUseLibraryCourse, onUseWatchDistance, onFinishWhereRunStopped, onClearProblem } = props;
  const cell = "flex flex-wrap items-baseline gap-x-3 gap-y-1";

  if (problem) {
    return (
      <span role="alert" className={cell}>
        <span className="text-red-700 dark:text-red-400">{problem}</span>
        <FileInputLabel accept=".gpx" onFile={onCourseFile} className={LINK}>
          Upload another GPX
        </FileInputLabel>
        <button type="button" onClick={onClearProblem} aria-label="Dismiss" className={classMerge(QUIET, "hover:text-zinc-900 dark:hover:text-zinc-100")}>
          ✕
        </button>
      </span>
    );
  }

  if (courseName) {
    return (
      <span className={cell}>
        <CourseName name={courseName} />
        {shortOfFinishM >= NOTICEABLE_SHORTFALL_M && (
          <span className={QUIET} title="The course may have changed since it was drawn, or the watch stopped early">
            ends {formatDistance(shortOfFinishM, units)} {units} short ·{" "}
            <button type="button" onClick={onFinishWhereRunStopped} className={LINK}>
              finish there
            </button>
          </span>
        )}
        <button type="button" onClick={onUseWatchDistance} className={LINK}>
          Use watch distance
        </button>
      </span>
    );
  }

  const markers = `${units === "km" ? "km" : "mile"} markers`;
  const watchError =
    distanceError &&
    `The watch measured ${formatDistance(distanceError.watchDistanceM, units)} ${units}, against ${formatDistance(distanceError.officialDistanceM, units)} ${units} for the course. `;
  return (
    <span className={cell}>
      {distanceError && (
        <s className={classMerge(QUIET, "tabular-nums")} title="Distance measured by the watch">
          {formatDistance(distanceError.watchDistanceM, units)} {units}
        </s>
      )}
      {libraryCourseName && (
        <button
          type="button"
          onClick={onUseLibraryCourse}
          title={`${watchError ?? ""}Snapping to the course line makes splits match the ${markers}.`}
          className={SNAP_BUTTON}
        >
          Snap to {libraryCourseName}
        </button>
      )}
      <FileInputLabel accept=".gpx" onFile={onCourseFile} className={LINK}>
        {libraryCourseName ? "or upload a GPX" : "Upload a course GPX"}
      </FileInputLabel>
    </span>
  );
}

/** The course a race is measured along; the route icon says it's a course rather than a race name. */
export function CourseName({ name }: { name: string }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 font-medium text-zinc-900 dark:text-zinc-100">
      <FontAwesomeIcon icon={faRoute} className="self-center text-xs text-zinc-400 dark:text-zinc-500" />
      {name}
    </span>
  );
}
