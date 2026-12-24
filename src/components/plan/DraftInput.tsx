"use client";

import { useState, type ComponentProps } from "react";

type Props = Omit<ComponentProps<"input">, "value" | "onChange"> & { value: string; onCommit: (text: string) => void };

/** Applies on Enter or when leaving the field, because a half-typed time or distance is often a valid one. */
export function DraftInput({ value, onCommit, ...inputProps }: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft != null) onCommit(draft);
    setDraft(null);
  }

  return (
    <input
      {...inputProps}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && commit()}
    />
  );
}
