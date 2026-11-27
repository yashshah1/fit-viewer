import { RaceViewer } from "@/components/RaceViewer";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">Race splits</h1>
      <RaceViewer />
    </main>
  );
}
