"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { MeResponse } from "@/lib/strava/types";
import { TrackDropzone } from "./TrackDropzone";

type Athlete = MeResponse["athlete"];

type Props = {
  onFile: (file: File) => void;
  /** A race is on screen, so the chooser folds into a single row the user can open. */
  isCollapsible: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

/** The official button; Strava's brand guidelines don't allow restyling it. */
export function ConnectWithStrava() {
  return (
    // A full navigation, since the login route redirects to Strava's consent page.
    <a href="/api/strava/login" className="inline-block">
      <Image src="/strava/connect-with-strava.svg" alt="Connect with Strava" width={237} height={48} loading="eager" className="h-12 w-auto" />
    </a>
  );
}

export function StartChooser({ onFile, isCollapsible, isOpen, onOpenChange }: Props) {
  /** `undefined` until `/api/strava/me` answers, so neither state flashes before it's known. */
  const [athlete, setAthlete] = useState<Athlete | undefined>(undefined);
  const stravaError = useSearchParams().get("strava_error");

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

  const isExpanded = !isCollapsible || isOpen;

  return (
    <div className="flex flex-col gap-3">
      {isCollapsible && (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => onOpenChange(!isOpen)}
          className="flex items-center gap-2 self-start rounded-md border border-zinc-200 px-3 py-1.5 text-sm text-zinc-700 hover:border-zinc-400 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-600"
        >
          <span aria-hidden className={`inline-block transition-transform ${isOpen ? "rotate-90" : ""}`}>
            ▸
          </span>
          Load another race
        </button>
      )}
      {isExpanded && stravaError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          Strava: {stravaError}
        </p>
      )}
      {isExpanded && <Choices athlete={athlete} onFile={onFile} onDisconnect={disconnect} />}
    </div>
  );
}

type ChoicesProps = { athlete: Athlete | undefined; onFile: (file: File) => void; onDisconnect: () => void };

/** Holds the height of the two choices while the Strava connection is unknown, so the page doesn't jump. */
export function ChoicesPlaceholder() {
  return <div aria-busy className="h-[280px] animate-pulse rounded-lg bg-zinc-50 sm:h-[140px] dark:bg-zinc-900" />;
}

function Choices({ athlete, onFile, onDisconnect }: ChoicesProps) {
  if (athlete === undefined) return <ChoicesPlaceholder />;
  if (athlete === null) {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <TrackDropzone onFile={onFile} />
        <ChoiceCard>
          <ConnectWithStrava />
          <span className="text-sm text-zinc-500">Pick a race from your Strava activities.</span>
        </ChoiceCard>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-4 sm:grid-cols-2">
        <ChoiceCard>
          <Link
            href="/strava"
            className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Search Strava
          </Link>
          <span className="text-sm text-zinc-500">Find a race among your Strava activities.</span>
        </ChoiceCard>
        <TrackDropzone onFile={onFile} />
      </div>
      <p className="text-sm text-zinc-500">
        Connected as {athlete.firstname} ·{" "}
        <button type="button" onClick={onDisconnect} className="underline underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">
          Disconnect
        </button>
      </p>
    </div>
  );
}

function ChoiceCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-zinc-200 px-6 py-6 text-center dark:border-zinc-800">
      {children}
    </div>
  );
}
