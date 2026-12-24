"use client";

import type { KeyboardEvent } from "react";

type Props = {
  savedSec: number;
  /** The furthest the slider goes either way. */
  maxSec: number;
  label: string;
  valueText: string;
  onChange: (savedSec: number) => void;
};

const THUMB_PX = 20;
const LONG_LEG_MAX_SEC = 150;

/** Last time sits in the middle; right is faster and left is slower, on every leg alike. */
export function LegSlider({ savedSec, maxSec, label, valueText, onChange }: Props) {
  const stepSec = maxSec >= LONG_LEG_MAX_SEC ? 15 : 5;
  const share = maxSec === 0 ? 0.5 : (savedSec + maxSec) / (2 * maxSec);
  const color = savedSec > 0 ? "var(--chart-series)" : savedSec < 0 ? "var(--chart-series-2)" : "var(--chart-text)";
  const positionAt = (at: number) => `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${at})`;

  const change = (nextSec: number) => onChange(Math.max(-maxSec, Math.min(maxSec, nextSec)));

  // The input itself steps by a second, so it can show a leg evened out to any time.
  function handleKeyDown(event: KeyboardEvent) {
    const direction = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    change(savedSec + direction * stepSec);
  }

  return (
    <div className="relative flex h-8 items-center">
      <span className="absolute inset-x-0 h-1 rounded-full bg-zinc-200 dark:bg-zinc-800" />
      <span
        className="absolute h-1"
        style={{ left: positionAt(Math.min(share, 0.5)), right: `calc(100% - ${positionAt(Math.max(share, 0.5))})`, background: color }}
      />
      <span className="absolute left-1/2 h-3 w-0.5 -translate-x-1/2 bg-zinc-400 dark:bg-zinc-600" />
      <input
        type="range"
        min={-maxSec}
        max={maxSec}
        step={1}
        value={savedSec}
        aria-label={label}
        aria-valuetext={valueText}
        onChange={(event) => change(Math.round(Number(event.target.value) / stepSec) * stepSec)}
        onKeyDown={handleKeyDown}
        style={{ color }}
        className="relative h-8 w-full cursor-grab appearance-none bg-transparent focus-visible:outline-none active:cursor-grabbing [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-current [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-current [&::-webkit-slider-thumb]:bg-white focus-visible:[&::-moz-range-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-offset-2 dark:[&::-moz-range-thumb]:bg-zinc-950 dark:[&::-webkit-slider-thumb]:bg-zinc-950"
      />
    </div>
  );
}
