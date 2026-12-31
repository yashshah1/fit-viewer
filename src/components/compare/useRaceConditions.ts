"use client";

import { useEffect, useState } from "react";
import { raceId, type LoadedRace } from "@/lib/loadedRace";
import { loadConditions, type ConditionsResult } from "@/lib/weather/raceConditions";
import { raceWindow } from "@/lib/weather/raceWeather";

/** Each race's weather by its id, filled in as it arrives. */
export function useRaceConditions(races: LoadedRace[]): Map<string, ConditionsResult> {
  const [conditionsById, setConditionsById] = useState(new Map<string, ConditionsResult>());

  useEffect(() => {
    let isCurrent = true;
    for (const race of races) {
      const raceTimeAndPlace = raceWindow(race.track, race.startMs);
      const loading = raceTimeAndPlace ? loadConditions(raceTimeAndPlace) : Promise.resolve("unavailable" as const);
      loading.then((conditions) => {
        if (isCurrent) setConditionsById((current) => new Map(current).set(raceId(race), conditions));
      });
    }
    return () => {
      isCurrent = false;
    };
  }, [races]);

  return conditionsById;
}
