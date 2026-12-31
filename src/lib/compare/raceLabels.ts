export type LabelledRace = { name: string; startMs: number };

const day: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

/**
 * Short names that tell races apart at a glance: each race's year if no other shares it, otherwise its date.
 * File names such as "Squamish_2023_50M" are too long for table headers and differ only in the middle, so
 * they're the last resort, for several runners in one race. The open race comes first.
 */
export function raceLabels(races: LabelledRace[]): string[] {
  const dates = races.map((race) => new Date(race.startMs));
  const years = dates.map((date) => String(date.getFullYear()));
  const isOneYear = new Set(years).size === 1;
  const days = dates.map((date) => date.toLocaleDateString(undefined, isOneYear ? day : { ...day, year: "numeric" }));
  if (races.length === 2 && days[0] === days[1]) return ["This race", "Other race"];
  return races.map(({ name }, index) => {
    if (isOnly(years, index)) return years[index];
    return isOnly(days, index) ? days[index] : name;
  });
}

const isOnly = (labels: string[], index: number) => labels.filter((label) => label === labels[index]).length === 1;
