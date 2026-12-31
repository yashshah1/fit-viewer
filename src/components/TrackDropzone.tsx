"use client";

import { useState, type DragEvent } from "react";
import { classMerge } from "@/lib/classMerge";

type Props = { hint?: string } & (
  | { onFile: (file: File) => void; onFiles?: undefined }
  /** Takes several at once. */
  | { onFiles: (files: File[]) => void; onFile?: undefined }
);

const RACE_FILE_HINT = ".fit or .gpx from Garmin, Strava, etc. The file stays on your computer.";

export function TrackDropzone({ onFile, onFiles, hint = RACE_FILE_HINT }: Props) {
  const [isDragging, setIsDragging] = useState(false);

  function takeFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (onFiles) onFiles([...files]);
    else onFile(files[0]);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    takeFiles(event.dataTransfer.files);
  }

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={classMerge(
        "flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors",
        isDragging ? "border-orange-500 bg-orange-50 dark:bg-orange-950/30" : "border-zinc-300 hover:border-zinc-400 dark:border-zinc-700",
      )}
    >
      <span className="font-medium">{onFiles ? "Drop race files here, or click to choose" : "Drop a race file here, or click to choose"}</span>
      <span className="text-sm text-muted">{hint}</span>
      <input
        type="file"
        accept=".fit,.gpx"
        multiple={onFiles != null}
        className="sr-only"
        onChange={(event) => {
          takeFiles(event.target.files);
          event.target.value = "";
        }}
      />
    </label>
  );
}
