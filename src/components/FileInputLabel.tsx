"use client";

import type { ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";

type Props = { accept: string; onFile: (file: File) => void; className?: string; title?: string; children: ReactNode };

/** A link- or button-styled label that opens the file picker. */
export function FileInputLabel({ accept, onFile, className, title, children }: Props) {
  return (
    <label title={title} className={classMerge("cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-zinc-500", className)}>
      {children}
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          // Picking the same file again after an error should still fire a change.
          event.target.value = "";
        }}
      />
    </label>
  );
}
