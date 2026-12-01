import { mean } from "@/lib/mean";
import type { TimeSpan, TrackPoint } from "@/lib/track";
import { METRES_PER_UNIT } from "@/lib/units";
import type { GradeProfile } from "./gap";
import { distanceAtTime, timeAtDistance } from "./interpolate";
import { makeSegment, type Segment } from "./segment";
import { segmentStats } from "./segmentStats";
import { stoppedRuns } from "./stops";

/** A penalty lap is run straight after lap 4 by a runner who vomited. */
export type BeerMileLeg = "beer" | "lap" | "penalty";

/** One beer or lap, by watch time. The legs of a race cover the recording end to end. */
export type BeerMileLegSpan = TimeSpan & { leg: BeerMileLeg };

export type BeerMile = {
  /** Beer 1, Lap 1, Beer 2, … Lap 4, then any penalty laps. */
  legs: Segment[];
  /** The watch was started after the first beer was drunk, so `legs` opens with Lap 1. */
  isFirstBeerMissing: boolean;
  drinkingSec: number;
  runningSec: number;
  fastestBeer: Segment;
  slowestBeer: Segment;
  /** A mile, plus 400 m for each penalty lap. */
  officialDistanceM: number;
};

const LAP_COUNT = 4;
const OFFICIAL_LAP_M = METRES_PER_UNIT.mi / LAP_COUNT;
const PENALTY_LAP_M = 400;
const MAX_PENALTY_LAPS = 2;

/** Even a fast chug takes this long; a shorter stop is a stumble or a GPS hiccup. */
const MIN_BEER_SEC = 4;
/** By watch distance: GPS can miss the start of lap 1, and a loop off a track can run long. */
const MIN_LAP_M = 250;
const MAX_LAP_M = 600;
/** Runners shuffle about the transition zone while they drink, so anything slower than a walk is part of a beer. */
const NOT_RUNNING_SPEED_MPS = 1.5;

/**
 * Beers and laps, or null when the recording isn't a beer mile. The three longest stops split it into
 * four lap-length runs; a stop at the very start is beer 1, which watches started late miss.
 */
export function findBeerMileLegs(track: TrackPoint[]): BeerMileLegSpan[] | null {
  const lastIndex = track.length - 1;
  const stops = stoppedRuns(track, notRunningFlags(track)).filter(
    ({ first, last }) => track[last].elapsedSec - track[first].elapsedSec >= MIN_BEER_SEC,
  );
  const firstBeer = stops.find(({ first }) => first === 0);
  const stopSec = ({ first, last }: { first: number; last: number }) => track[last].elapsedSec - track[first].elapsedSec;
  const beersBetweenLaps = stops
    .filter(({ first, last }) => first > 0 && last < lastIndex)
    .sort((a, b) => stopSec(b) - stopSec(a))
    .slice(0, LAP_COUNT - 1)
    .sort((a, b) => a.first - b.first);
  if (beersBetweenLaps.length < LAP_COUNT - 1) return null;

  const runStarts = [firstBeer?.last ?? 0, ...beersBetweenLaps.map(({ last }) => last)];
  const runEnds = [...beersBetweenLaps.map(({ first }) => first), lastIndex];
  const runDistancesM = runStarts.map((start, index) => track[runEnds[index]].distanceM - track[start].distanceM);
  const fullLapsM = runDistancesM.slice(0, LAP_COUNT - 1);
  const lastRunM = runDistancesM[LAP_COUNT - 1];
  if ([...fullLapsM, lastRunM].some((distanceM) => distanceM < MIN_LAP_M)) return null;
  if (fullLapsM.some((distanceM) => distanceM > MAX_LAP_M)) return null;
  const penaltyLaps = Math.max(0, Math.round(lastRunM / mean(fullLapsM)!) - 1);
  if (penaltyLaps > MAX_PENALTY_LAPS) return null;

  const span = (leg: BeerMileLeg, first: number, last: number): BeerMileLegSpan => ({
    leg,
    startSec: track[first].elapsedSec,
    endSec: track[last].elapsedSec,
  });
  const legs = firstBeer ? [span("beer", firstBeer.first, firstBeer.last)] : [];
  beersBetweenLaps.forEach((beer, index) => {
    legs.push(span("lap", runStarts[index], runEnds[index]), span("beer", beer.first, beer.last));
  });
  return [...legs, ...lastRunLegs(track, runStarts[LAP_COUNT - 1], lastIndex, penaltyLaps)];
}

/** Lap 4 and the penalty laps after it, split by distance since the runner doesn't stop between them. */
function lastRunLegs(track: TrackPoint[], first: number, last: number, penaltyLaps: number): BeerMileLegSpan[] {
  const startM = track[first].distanceM;
  const runM = track[last].distanceM - startM;
  const officialRunM = OFFICIAL_LAP_M + penaltyLaps * PENALTY_LAP_M;
  const boundariesSec = Array.from({ length: penaltyLaps }, (_, index) =>
    timeAtDistance(track, startM + (runM * (OFFICIAL_LAP_M + index * PENALTY_LAP_M)) / officialRunM),
  );
  const startsSec = [track[first].elapsedSec, ...boundariesSec];
  const endsSec = [...boundariesSec, track[last].elapsedSec];
  return startsSec.map((startSec, index) => ({ leg: index === 0 ? "lap" : "penalty", startSec, endSec: endsSec[index] }));
}

/**
 * Both the watch's speed and the speed from distance must be slow: the watch's lags as the runner sets off,
 * and distance advances in steps that read 0 for some running seconds. A watch that records nothing while
 * standing leaves one long gap, covered slowly.
 */
function notRunningFlags(track: TrackPoint[]): boolean[] {
  return track.map((point, index) => {
    const previous = track[index - 1];
    if (!previous) return false;
    const distanceSpeedMps = (point.distanceM - previous.distanceM) / (point.elapsedSec - previous.elapsedSec);
    return Math.max(point.speedMps ?? 0, distanceSpeedMps) < NOT_RUNNING_SPEED_MPS;
  });
}

const officialLegM = (leg: BeerMileLeg) => (leg === "beer" ? 0 : leg === "lap" ? OFFICIAL_LAP_M : PENALTY_LAP_M);

/**
 * The track in official metres: distance holds still through each beer, so GPS drift while
 * standing isn't counted as running, and each lap is stretched to a quarter mile.
 */
export function officialBeerMileTrack(track: TrackPoint[], legs: BeerMileLegSpan[]): TrackPoint[] {
  let officialM = 0;
  const measuredLegs = legs.map((leg) => {
    const startM = officialM;
    officialM += officialLegM(leg.leg);
    return { ...leg, startM, watchStartM: distanceAtTime(track, leg.startSec), watchEndM: distanceAtTime(track, leg.endSec) };
  });
  return track.map((point) => {
    const leg = measuredLegs.findLast(({ startSec }) => startSec <= point.elapsedSec) ?? measuredLegs[0];
    if (leg.leg === "beer") return { ...point, distanceM: leg.startM };
    const share = (point.distanceM - leg.watchStartM) / (leg.watchEndM - leg.watchStartM);
    return { ...point, distanceM: leg.startM + share * officialLegM(leg.leg) };
  });
}

export function beerMile(track: TrackPoint[], legSpans: BeerMileLegSpan[], profile: GradeProfile | null): BeerMile {
  const isFirstBeerMissing = legSpans[0].leg !== "beer";
  const counts: Record<BeerMileLeg, number> = { beer: isFirstBeerMissing ? 1 : 0, lap: 0, penalty: 0 };
  const legs = legSpans.map(({ leg, startSec, endSec }) => {
    const number = ++counts[leg];
    const label = leg === "beer" ? `Beer ${number}` : leg === "lap" ? `Lap ${number}` : `Penalty lap ${number}`;
    const span = { startSec, endSec, startDistanceM: distanceAtTime(track, startSec), endDistanceM: distanceAtTime(track, endSec) };
    const segment = { ...makeSegment(`beer-mile-${leg}-${number}`, label, "beerMile", span), beerMileLeg: leg };
    // Grade-adjusted pace means nothing while standing still.
    return { ...segment, ...segmentStats(track, span, leg === "beer" ? null : profile) };
  });
  const beersByTime = legs.filter((segment) => segment.beerMileLeg === "beer").sort((a, b) => a.durationSec - b.durationSec);
  const totalSec = (wanted: (leg: BeerMileLeg) => boolean) =>
    legs.filter((segment) => wanted(segment.beerMileLeg)).reduce((sum, segment) => sum + segment.durationSec, 0);
  return {
    legs,
    isFirstBeerMissing,
    drinkingSec: totalSec((leg) => leg === "beer"),
    runningSec: totalSec((leg) => leg !== "beer"),
    fastestBeer: beersByTime[0],
    slowestBeer: beersByTime[beersByTime.length - 1],
    officialDistanceM: legSpans.reduce((sum, { leg }) => sum + officialLegM(leg), 0),
  };
}
