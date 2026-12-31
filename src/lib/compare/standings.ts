import { distanceAtTime, timeAtDistance } from "@/lib/analysis/interpolate";
import type { TrackPoint } from "@/lib/track";
import type { Comparison } from "./comparison";
import { OPEN_RACE_ID } from "./entrant";
import { finishSec, positionAtTime, referenceSecAt } from "./sameTime";

/** One runner's place at a moment of the race clock. */
export type Standing = {
  /** An entrant's id, or `OPEN_RACE_ID`. */
  id: string;
  /** How long after the leader they passed where they are now, or finished; 0 for the leader, null where the leader has no time there. */
  behindSec: number | null;
  /** Their finish time, once they're in. */
  finishedSec: number | null;
};

type Runner = {
  id: string;
  positionM: number;
  /** When they finished, on the reference's clock; null while still running. */
  finishedAtSec: number | null;
  /** When they passed a place on the reference's axis, on the reference's clock. */
  passedAtSec: (distanceM: number) => number | null;
};

/**
 * Everyone in order at a moment of the reference's clock, the leader first. The gap is in time, as runners count it,
 * by when the leader passed the same place. A race compared over a shared stretch isn't timed from the start like
 * the others, so it's only placed when it's the only one.
 */
export function standingsAt(reference: TrackPoint[], comparisons: (Comparison & { id: string })[], clockSec: number): Standing[] {
  const placed = comparisons.filter(({ sharedRange }) => !sharedRange || comparisons.length === 1);
  const runners = [openRunner(reference, clockSec), ...placed.flatMap((comparison) => otherRunner(comparison, clockSec) ?? [])].sort(byPlace);
  const [leader] = runners;
  const startSec = reference[0].elapsedSec;
  return runners.map(({ id, positionM, finishedAtSec }) => {
    const finishedSec = finishedAtSec == null ? null : finishedAtSec - startSec;
    if (id === leader.id) return { id, behindSec: 0, finishedSec };
    if (finishedAtSec != null && leader.finishedAtSec != null) return { id, behindSec: finishedAtSec - leader.finishedAtSec, finishedSec };
    const leaderPassedSec = leader.passedAtSec(positionM);
    return { id, behindSec: leaderPassedSec == null ? null : Math.max(0, clockSec - leaderPassedSec), finishedSec };
  });
}

/** Whoever is in goes by finish time, ahead of everyone still out, who go by how far they've got. */
function byPlace(a: Runner, b: Runner): number {
  if (a.finishedAtSec != null && b.finishedAtSec != null) return a.finishedAtSec - b.finishedAtSec;
  if (a.finishedAtSec != null) return -1;
  if (b.finishedAtSec != null) return 1;
  return b.positionM - a.positionM;
}

function openRunner(reference: TrackPoint[], clockSec: number): Runner {
  return {
    id: OPEN_RACE_ID,
    positionM: distanceAtTime(reference, clockSec),
    finishedAtSec: clockSec >= finishSec(reference) ? finishSec(reference) : null,
    passedAtSec: (distanceM) => timeAtDistance(reference, distanceM),
  };
}

function otherRunner(comparison: Comparison & { id: string }, clockSec: number): Runner | null {
  const positionM = positionAtTime(comparison, clockSec);
  if (positionM == null) return null;
  const { aligned, track } = comparison;
  const finishedAtSec = referenceSecAt(comparison, finishSec(track));
  return {
    id: comparison.id,
    positionM,
    finishedAtSec: clockSec >= finishedAtSec ? finishedAtSec : null,
    passedAtSec: (distanceM) =>
      distanceM < aligned[0].distanceM || distanceM > aligned[aligned.length - 1].distanceM ? null : referenceSecAt(comparison, timeAtDistance(aligned, distanceM)),
  };
}
