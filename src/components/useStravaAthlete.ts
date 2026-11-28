"use client";

import { useEffect, useState } from "react";
import type { MeResponse } from "@/lib/strava/types";

export type StravaAthlete = MeResponse["athlete"];

/**
 * Who is connected to Strava: `undefined` until `/api/strava/me` answers, so neither the connected
 * nor the disconnected controls flash before it's known; `null` when nobody is.
 */
export function useStravaAthlete() {
  const [athlete, setAthlete] = useState<StravaAthlete | undefined>(undefined);

  useEffect(() => {
    let isCurrent = true;
    fetch("/api/strava/me")
      .then((response) => (response.ok ? (response.json() as Promise<MeResponse>) : { athlete: null }))
      .catch(() => ({ athlete: null }))
      .then((me) => {
        if (isCurrent) setAthlete(me.athlete);
      });
    return () => {
      isCurrent = false;
    };
  }, []);

  async function disconnect() {
    await fetch("/api/strava/logout", { method: "POST" });
    setAthlete(null);
  }

  return { athlete, disconnect };
}
