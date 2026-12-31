"use client";

import { useState, type DragEvent } from "react";
import { classMerge } from "@/lib/classMerge";

type Props = { onFile: (file: File) => void; hint?: string };

const RACE_FILE_HINT = ".fit or .gpx from Garmin, Strava, etc. The file stays on your computer.";

export function TrackDropzone({ onFile, hint = RACE_FILE_HINT }: Props) {
  const [isDragging, setIsDragging] = useState(false);

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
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
      <span className="font-medium">Drop a race file here, or click to choose</span>
      <span className="text-sm text-muted">{hint}</span>
      <input
        type="file"
        accept=".fit,.gpx"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
    </label>
  );
}
