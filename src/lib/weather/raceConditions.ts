import { limitConcurrency } from "@/lib/limitConcurrency";
import { heatSlowdown } from "./raceForecast";
import { fetchRaceConditions, openMeteoUrl, type RaceConditions, type RaceWindow } from "./raceWeather";

/** `unavailable` covers a failed request and a gap in the archive alike: either way there's nothing to show. */
export type ConditionsResult = RaceConditions | "unavailable";

/** Open-Meteo answers 429 to more than a handful of requests at once, which a table of races would send. */
const takeTurn = limitConcurrency(3);

/**
 * Past weather doesn't change, so each race is fetched once per page. A failure stays cached too: the chart
 * re-renders on every hover, and retrying on each one would flood Open-Meteo. Reloading the page retries.
 */
const conditionsByUrl = new Map<string, Promise<ConditionsResult>>();

export function loadConditions(raceTimeAndPlace: RaceWindow): Promise<ConditionsResult> {
  const url = openMeteoUrl(raceTimeAndPlace);
  const cached = conditionsByUrl.get(url);
  if (cached) return cached;
  const loading = takeTurn(() => fetchRaceConditions(raceTimeAndPlace))
    .then((conditions) => conditions ?? ("unavailable" as const))
    .catch(() => "unavailable" as const);
  conditionsByUrl.set(url, loading);
  return loading;
}

export const averageTempC = ({ startTempC, finishTempC }: RaceConditions) => (startTempC + finishTempC) / 2;

/**
 * The pace the same effort would have given in cool weather, for comparing a hot race with a cold one. An estimate:
 * heat slows some runners far more than others.
 */
export function coolPaceSecPerKm(paceSecPerKm: number, conditions: RaceConditions): number {
  return paceSecPerKm / (1 + heatSlowdown(averageTempC(conditions), conditions.dewPointC));
}
