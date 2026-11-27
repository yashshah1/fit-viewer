"use client";

import { useEffect, useState } from "react";

const STORAGE_PREFIX = "race-splits:";

/**
 * State that survives a reload in this browser. Storage can be blocked (private windows,
 * cleared site data), in which case it quietly behaves like plain state.
 */
export function useStoredState<T>(key: string, fallback: T, isValid: (value: unknown) => value is T) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return fallback;
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_PREFIX + key) ?? "null");
      return isValid(stored) ? stored : fallback;
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    } catch {
      // Storage unavailable; the setting just won't persist.
    }
  }, [key, value]);

  return [value, setValue] as const;
}
