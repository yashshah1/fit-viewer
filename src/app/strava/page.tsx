import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { StravaSearch } from "@/components/StravaSearch";

export const metadata: Metadata = { title: "Search Strava" };

export default function StravaSearchPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        ← Back
      </Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Search Strava</h1>
        {/* Strava supplies a white version for dark backgrounds; its marks mustn't be recoloured. */}
        <Image src="/strava/powered-by-strava.svg" alt="Powered by Strava" width={138} height={14} className="dark:hidden" />
        <Image
          src="/strava/powered-by-strava-white.svg"
          alt="Powered by Strava"
          width={138}
          height={14}
          className="hidden dark:block"
        />
      </div>
      <StravaSearch />
    </main>
  );
}
