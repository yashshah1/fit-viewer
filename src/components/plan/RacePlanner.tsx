"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { TrackParseError } from "@/lib/parse/buildTrack";
import { readPlanFile, type PlanSource } from "@/lib/plan/readPlanFile";
import { fetchStravaRace, parseActivityId, stravaLoadError, type LoadError } from "@/lib/strava/fetchRace";
import { isUnits, type Units } from "@/lib/units";
import { Dialog } from "../Dialog";
import { FileInputLabel } from "../FileInputLabel";
import { ConnectWithStrava } from "../StartChooser";
import { StravaActivityBrowser } from "../StravaSearch";
import { TrackDropzone } from "../TrackDropzone";
import { useStoredState } from "../useStoredState";
import { useStravaAthlete } from "../useStravaAthlete";
import { NewCoursePlan } from "./NewCoursePlan";
import { getPlanSource, setPlanSource, usePlanSource } from "./planSource";
import { PreviousRacePlan } from "./PreviousRacePlan";

const stravaIdOf = (source: PlanSource | null) => (source?.kind === "race" ? source.race.stravaActivityId : undefined);

export function RacePlanner() {
  const router = useRouter();
  const source = usePlanSource();
  const [units] = useStoredState<Units>("units", "km", isUnits);
  const { athlete } = useStravaAthlete();
  const stravaActivityId = parseActivityId(useSearchParams().get("strava"));
  const [error, setError] = useState<(LoadError & { stravaActivityId?: number }) | null>(null);
  const [isPickingFromStrava, setIsPickingFromStrava] = useState(false);
  const isLoadingStrava =
    stravaActivityId != null && stravaIdOf(source) !== stravaActivityId && error?.stravaActivityId !== stravaActivityId;

  useEffect(() => {
    if (stravaActivityId == null || stravaIdOf(getPlanSource()) === stravaActivityId) return;
    // Dropping a file meanwhile removes the id from the URL, and that race must not be replaced when this resolves.
    let isCurrent = true;
    fetchStravaRace(stravaActivityId)
      .then((race) => {
        if (!isCurrent) return;
        setPlanSource({ kind: "race", race });
        setError(null);
      })
      .catch((caught) => isCurrent && setError({ ...stravaLoadError(caught), stravaActivityId }));
    return () => {
      isCurrent = false;
    };
  }, [stravaActivityId]);

  async function handleFile(file: File) {
    try {
      setPlanSource(readPlanFile(file.name, await file.arrayBuffer()));
      setError(null);
      // A file can't be fetched again, so an earlier Strava race mustn't come back on reload.
      window.history.replaceState(null, "", "/plan");
    } catch (caught) {
      setError({ message: caught instanceof TrackParseError ? caught.message : "Could not read this file." });
    }
  }

  function pickFromStrava(activityId: number) {
    setIsPickingFromStrava(false);
    setError(null);
    router.push(`/plan?strava=${activityId}`);
  }

  const loadStatus = (
    <>
      {isLoadingStrava && <p className="text-sm text-zinc-500">Loading from Strava…</p>}
      {error && !isLoadingStrava && (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-sm text-red-600 dark:text-red-400">{error.message}</p>
          {error.needsReconnect && <ConnectWithStrava />}
        </div>
      )}
    </>
  );
  const stravaDialog = isPickingFromStrava && (
    <Dialog title="Plan from a Strava activity" onClose={() => setIsPickingFromStrava(false)}>
      <StravaActivityBrowser
        onReconnectNeeded={() => {
          setIsPickingFromStrava(false);
          setError({ message: "Your Strava connection has expired.", needsReconnect: true });
        }}
        onPick={(activity) => pickFromStrava(activity.id)}
      />
    </Dialog>
  );

  if (!source) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
          Review a race instead
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Plan a race</h1>
          <p className="text-zinc-600 dark:text-zinc-400">
            Run it before? Drop that race to start from your own times. New to you? Drop the course&apos;s GPX and plan from your goal time.
          </p>
        </div>
        <TrackDropzone onFile={handleFile} hint="A past race as .fit or .gpx, or a course as .gpx. The file stays on your computer." />
        {athlete === null && <ConnectWithStrava />}
        {athlete && (
          <button
            type="button"
            onClick={() => setIsPickingFromStrava(true)}
            className="self-start rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Choose from Strava
          </button>
        )}
        {loadStatus}
        {stravaDialog}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pt-5 text-sm text-zinc-500 print:hidden">
        <h1 className="text-lg font-bold tracking-tight text-(--foreground)">{source.kind === "race" ? source.race.name : source.course.name}</h1>
        <FileInputLabel accept=".fit,.gpx" onFile={handleFile} className="underline underline-offset-2">
          Use another file
        </FileInputLabel>
        {athlete && (
          <button type="button" onClick={() => setIsPickingFromStrava(true)} className="underline underline-offset-2">
            Choose from Strava
          </button>
        )}
        <Link href="/" className="ml-auto underline underline-offset-2">
          Review a race
        </Link>
      </div>
      {loadStatus}
      {/* A plan's legs belong to one course, so another race or course starts a new plan. */}
      {source.kind === "race" ? (
        <PreviousRacePlan key={source.race.startMs} race={source.race} units={units} />
      ) : (
        <NewCoursePlan key={`${source.course.name}-${source.course.points.length}`} course={source.course} units={units} />
      )}
      {stravaDialog}
    </main>
  );
}
