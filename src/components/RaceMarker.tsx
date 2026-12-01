/** Which race a line is about while two are compared, shown as in the totals row: its chart colour and label. */
export type RaceMark = { label: string; colorVar: string };

export function RaceMarker({ race }: { race: RaceMark }) {
  return (
    <span className="inline-flex items-baseline gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
      <span className="inline-block h-0.5 w-4 self-center" style={{ background: `var(${race.colorVar})` }} />
      {race.label}
    </span>
  );
}
