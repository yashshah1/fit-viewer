"use client";

import type { ReactNode } from "react";
import { classMerge } from "@/lib/classMerge";

type Props = { accept: string; className?: string; title?: string; children: ReactNode } & (
  | { onFile: (file: File) => void; onFiles?: undefined }
  /** Lets several be picked at once. */
  | { onFiles: (files: File[]) => void; onFile?: undefined }
);

/** A link- or button-styled label that opens the file picker. */
export function FileInputLabel({ accept, onFile, onFiles, className, title, children }: Props) {
  return (
    <label title={title} className={classMerge("cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-zinc-500", className)}>
      {children}
      <input
        type="file"
        accept={accept}
        multiple={onFiles != null}
        className="sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (files.length > 0) {
            if (onFiles) onFiles(files);
            else onFile(files[0]);
          }
          // Picking the same file again after an error should still fire a change.
          event.target.value = "";
        }}
      />
    </label>
  );
}
