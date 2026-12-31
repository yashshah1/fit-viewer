import type { BeerMile } from "@/lib/analysis/beerMile";
import type { LapSpread } from "@/lib/analysis/lapSpread";
import { classMerge } from "@/lib/classMerge";
import { formatDuration } from "@/lib/format";
import { RaceMarker, type RaceMark } from "./RaceMarker";

/** One race's split; `race` says whose it is while two races share the table. */
export type HalvesSplit = { diffSec: number; race?: RaceMark };

export function HalvesSummary({ splits }: { splits: HalvesSplit[] }) {
  return (
    <div className="mt-3 flex flex-col gap-1">
      {splits.map(({ diffSec, race }) => {
        const isNegativeSplit = diffSec < 0;
        return (
          <p
            key={race?.label ?? "race"}
            className={classMerge(
              "flex flex-wrap items-baseline gap-x-3 text-sm font-medium",
              isNegativeSplit ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-600 dark:text-zinc-400",
            )}
          >
            {race && <RaceMarker race={race} />}
            <span>
              {isNegativeSplit ? "Negative split" : "Positive split"}: second half {formatDuration(diffSec)} {isNegativeSplit ? "faster" : "slower"}{" "}
              than the first.
            </span>
          </p>
        );
      })}
    </div>
  );
}

export function LapSpreadSummary({ spread }: { spread: LapSpread }) {
  return (
    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
      Full laps: fastest {formatDuration(spread.fastest.durationSec)} ({spread.fastest.label}), slowest{" "}
      {formatDuration(spread.slowest.durationSec)} ({spread.slowest.label}),{" "}
      <span title="Standard deviation of the full 400 m lap times">spread ±{spread.stdDevSec.toFixed(1)} s</span>.
    </p>
  );
}

export function BeerSummary({ beerMile: { fastestBeer, slowestBeer } }: { beerMile: BeerMile }) {
  return (
    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
      Beers: fastest {formatDuration(fastestBeer.durationSec)} ({fastestBeer.label}), slowest{" "}
      {formatDuration(slowestBeer.durationSec)} ({slowestBeer.label}).
    </p>
  );
}
