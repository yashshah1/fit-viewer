export function mean(values: (number | undefined)[]): number | undefined {
  const present = values.filter((value): value is number => value != null);
  return present.length === 0 ? undefined : present.reduce((sum, value) => sum + value, 0) / present.length;
}
