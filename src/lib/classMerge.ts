import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Joins class names so that a later one replaces an earlier one it conflicts with. Without it the stylesheet's
 * order picks the winner, and a class passed to a component may do nothing. See the test for examples.
 */
export function classMerge(...classes: ClassValue[]): string {
  return twMerge(clsx(classes));
}
