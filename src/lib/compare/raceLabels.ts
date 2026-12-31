export type LabelledRace = { name: string; startMs: number };

const day: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

/**
 * Short names that tell races apart at a glance: their years when all differ, otherwise their dates.
 * File names such as "Squamish_2023_50M" are too long for table headers and differ only in the middle, so
 * they're the last resort, for several runners in one race. The open race comes first.
 */
export function raceLabels(races: LabelledRace[]): string[] {
  const dates = races.map((race) => new Date(race.startMs));
  const years = dates.map((date) => String(date.getFullYear()));
  if (areDistinct(years)) return years;
  const isOneYear = new Set(years).size === 1;
  const days = dates.map((date) => date.toLocaleDateString(undefined, isOneYear ? day : { ...day, year: "numeric" }));
  if (areDistinct(days)) return days;
  return races.length === 2 ? ["This race", "Other race"] : races.map((race) => race.name);
}

const areDistinct = (labels: string[]) => new Set(labels).size === labels.length;
