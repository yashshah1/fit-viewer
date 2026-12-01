"use client";

import type { DistanceError } from "@/lib/course/courseSuggestion";
import { formatDistance, type Units } from "@/lib/units";
import { FileInputLabel } from "./FileInputLabel";

/** Marks a notice about the compared race with its chart colour and label, as the totals row above it does. */
export type NoticeRace = { label: string; colorVar: string };

type Props = {
  units: Units;
  /** The compared race this notice is about; absent for the race being viewed. */
  race?: NoticeRace;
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
  const { units, race, distanceError, courseName, libraryCourseName, isCourseMode, shortOfFinishM, problem, isDismissed, onDismiss } = props;
  const { onCourseFile, onUseLibraryCourse, onUseWatchDistance, onFinishWhereRunStopped } = props;
  const marker = race && <RaceMarker race={race} />;
  // The compared race's row is edged in its chart colour; a problem stays red whichever race it's about.
  const edge = race ? { borderColor: `var(${race.colorVar})` } : undefined;
  const [yourRun, yourWatch] = race ? ["this run", "This watch"] : ["your run", "Your watch"];

  if (problem) {
    return (
      <div role="alert" className={`${ROW} border-red-400 dark:border-red-500`}>
        {marker}
        <p className="text-red-700 dark:text-red-400">{problem}</p>
        <FileInputLabel accept=".gpx" onFile={onCourseFile} className={`${QUIET_TEXT} ${LINK}`}>
          Upload another course GPX
        </FileInputLabel>
        <DismissButton onDismiss={onDismiss} />
      </div>
    );
  }

  if (courseName && isCourseMode) {
    return (
      <div className={`${ROW} border-zinc-300 dark:border-zinc-700`} style={edge}>
        {marker}
        <p className={`max-w-prose ${QUIET_TEXT}`}>
          Distances follow <span className="font-medium text-zinc-900 dark:text-zinc-100">{courseName}</span>.
          {shortOfFinishM > 0 &&
            ` ${race ? "This run" : "Your run"} ends ${formatDistance(shortOfFinishM, units)} ${units} before this course's finish. The course may have changed since it was drawn.`}
        </p>
        {shortOfFinishM > 0 && (
          <button type="button" onClick={onFinishWhereRunStopped} className={`${QUIET_TEXT} ${LINK}`}>
            {race ? "Finish where its watch stopped" : "Finish where my watch stopped"}
          </button>
        )}
        <button type="button" onClick={onUseWatchDistance} className={`${QUIET_TEXT} ${LINK}`}>
          Use watch distance
        </button>
      </div>
    );
  }

  if (courseName || isDismissed || (!distanceError && !libraryCourseName)) return null;

  const markers = `${units === "km" ? "km" : "mile"} markers`;
  return (
    <div className={`${ROW} border-zinc-400 dark:border-zinc-500`} style={edge}>
      {marker}
      {distanceError ? (
        <>
          <DistanceCorrection distanceError={distanceError} units={units} />
          <p className={`max-w-prose ${QUIET_TEXT}`}>
            {yourWatch} measured {formatDistance(Math.abs(distanceError.watchDistanceM - distanceError.officialDistanceM), units)}{" "}
            {units} {distanceError.watchDistanceM > distanceError.officialDistanceM ? "more" : "less"} than the course. Snap {yourRun} to
            the course line for splits that match the {markers}.
          </p>
        </>
      ) : (
        <p className={`max-w-prose ${QUIET_TEXT}`}>
          This looks like the {libraryCourseName}. Snapping to its course lines splits up with the {markers}.
        </p>
      )}
      {libraryCourseName ? (
        <>
          <button type="button" onClick={onUseLibraryCourse} className={PRIMARY_BUTTON}>
            Snap to {libraryCourseName} course
          </button>
          <FileInputLabel accept=".gpx" onFile={onCourseFile} className={`${QUIET_TEXT} ${LINK}`}>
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

function RaceMarker({ race }: { race: NoticeRace }) {
  return (
    <span className="flex items-baseline gap-2 text-sm font-medium">
      <span className="inline-block h-0.5 w-4 self-center" style={{ background: `var(${race.colorVar})` }} />
      {race.label}
    </span>
  );
}

/** The numbers show the problem before the sentence explains it. */
function DistanceCorrection({ distanceError, units }: { distanceError: DistanceError; units: Units }) {
  return (
    <p className="flex items-baseline gap-2 tabular-nums">
      <s className="text-zinc-500">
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
    <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
      ✕
    </button>
  );
}
