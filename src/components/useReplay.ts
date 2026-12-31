"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { defaultReplaySpeed } from "@/lib/compare/replay";

/** Twenty moves a second look smooth on the map, and every move redraws the chart too. */
const FRAME_SEC = 0.05;
/** The browser stops drawing a page in the background; after that the replay carries on from where it was. */
const MAX_FRAME_SEC = 0.25;

type ReplayRange = { startSec: number; endSec: number };

/** A race playing along its clock. `range` is the clock's first and last moments, or null while there's nothing to replay. */
export function useReplay(range: ReplayRange | null) {
  /** Where the replay has got to; null until it's started. */
  const [clockSec, setClockSec] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  /** Null follows the length of the race. */
  const [ownSpeed, setOwnSpeed] = useState<number | null>(null);
  const speed = ownSpeed ?? (range ? defaultReplaySpeed(range.endSec - range.startSec) : 1);

  // Whatever is compared next starts its own replay.
  if (!range && (clockSec != null || isPlaying || ownSpeed != null)) {
    setClockSec(null);
    setIsPlaying(false);
    setOwnSpeed(null);
  }

  const advance = useEffectEvent((frameSec: number) => {
    if (!range) return;
    const nextSec = Math.min(range.endSec, (clockSec ?? range.startSec) + Math.min(frameSec, MAX_FRAME_SEC) * speed);
    setClockSec(nextSec);
    if (nextSec >= range.endSec) setIsPlaying(false);
  });

  useEffect(() => {
    if (!isPlaying) return;
    let lastMs = performance.now();
    let frame = requestAnimationFrame(function tick(nowMs) {
      const frameSec = (nowMs - lastMs) / 1000;
      if (frameSec >= FRAME_SEC) {
        lastMs = nowMs;
        advance(frameSec);
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);

  /** Playing again from the finish starts over. */
  function toggle() {
    if (!range) return;
    if (!isPlaying && (clockSec == null || clockSec >= range.endSec)) setClockSec(range.startSec);
    setIsPlaying(!isPlaying);
  }

  function stop() {
    setIsPlaying(false);
    setClockSec(null);
  }

  return { clockSec, isPlaying, speed, toggle, stop, seek: setClockSec, setSpeed: setOwnSpeed };
}
