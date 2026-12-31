"use client";

import type { ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";

type Props = {
  title: string;
  onClose: () => void;
  /** Tailwind max-width class for the panel. */
  widthClassName?: string;
  children: ReactNode;
};

/** A modal panel over the page; a click outside, Esc or ✕ closes it. */
export function Dialog({ title, onClose, widthClassName = "max-w-4xl", children }: Props) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      onKeyDown={(event) => {
        // The page's single-key shortcuts act on the chart behind the dialog, so keys stop here.
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
      className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-scrim p-4 sm:py-10"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className={classMerge("flex w-full flex-col gap-6 rounded-lg border border-floating-border bg-floating p-5 shadow-lg", widthClassName)}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" autoFocus className="text-muted hover:text-zinc-900 dark:hover:text-zinc-100">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
