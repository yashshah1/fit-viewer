/**
 * Line colours in `chart.css`, the open race's first. Each pair stays apart for red-blind and green-blind
 * readers in both themes, which six is about the limit for.
 */
export const RACE_COLOR_VARS = ["--chart-series", "--chart-series-2", "--chart-series-3", "--chart-series-4", "--chart-series-5", "--chart-series-6"] as const;

export type RaceColorVar = (typeof RACE_COLOR_VARS)[number];

export const REFERENCE_COLOR_VAR: RaceColorVar = RACE_COLOR_VARS[0];

/** Counts the open race. */
export const MAX_RACES = RACE_COLOR_VARS.length;

/** The first colour no other race has, so the rest keep theirs as races come and go; undefined once all are taken. */
export function freeColorVar(taken: RaceColorVar[]): RaceColorVar | undefined {
  return RACE_COLOR_VARS.find((colorVar) => colorVar !== REFERENCE_COLOR_VAR && !taken.includes(colorVar));
}
