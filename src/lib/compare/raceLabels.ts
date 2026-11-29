/**
 * Short names that tell two races apart at a glance: the year when they differ, otherwise the date.
 * File names such as "Squamish_2023_50M" are too long for table headers and differ only in the middle.
 */
export function raceLabels(referenceStartMs: number, otherStartMs: number): { referenceLabel: string; label: string } {
  const reference = new Date(referenceStartMs);
  const other = new Date(otherStartMs);
  if (reference.getFullYear() !== other.getFullYear()) {
    return { referenceLabel: String(reference.getFullYear()), label: String(other.getFullYear()) };
  }
  const day = (date: Date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (day(reference) !== day(other)) return { referenceLabel: day(reference), label: day(other) };
  return { referenceLabel: "This race", label: "Other race" };
}
