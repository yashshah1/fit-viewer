import type { LoadedRace } from "@/lib/loadedRace";

/** A race to open in Review, and what to compare it with. */
export type ReviewSet = { race: LoadedRace; others: LoadedRace[] };

/**
 * What the Compare page wants opened, waiting for Review to be shown. It's handed over rather than put in the
 * URL because a dropped file can't be fetched again, and a Strava race needn't be.
 */
let waitingSet: ReviewSet | null = null;

export function openInReview(reviewSet: ReviewSet) {
  waitingSet = reviewSet;
}

export function takeReviewSet(): ReviewSet | null {
  const taken = waitingSet;
  waitingSet = null;
  return taken;
}
