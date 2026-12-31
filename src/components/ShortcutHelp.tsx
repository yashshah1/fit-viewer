"use client";

const SHORTCUTS: [keys: string, action: string][] = [
  ["Drag on chart", "Select a stretch"],
  ["Double-click", "Zoom to the selection, or back out"],
  ["z", "Zoom to the selection, or back out"],
  ["+  −", "Zoom the chart in or out around the cursor"],
  ["Pinch, or Ctrl + scroll", "Zoom the chart around the pointer"],
  ["Scroll sideways", "Pan a zoomed chart"],
  ["Scroll or pinch over the map", "Zoom the map around the pointer"],
  ["Esc", "Clear the selection"],
  ["s", "Smooth the chart"],
  ["b", "Switch the chart between lines and bars"],
  ["1 – 5", "Show or hide pace, elevation, heart rate, power, form"],
  ["← →", "Move along the course (chart focused)"],
  ["Shift + ← →", "Jump a whole km or mile, or 5 minutes when comparing by time"],
  ["[  ]", "Start or end the selection at the cursor"],
  ["Space", "Play or pause the race, when comparing at the same time"],
  ["Click on chart", "Move the replay to that moment"],
  ["?", "Show this list"],
];

export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-scrim p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-lg border border-floating-border bg-floating p-5 shadow-lg"
      >
        <h2 className="mb-3 font-semibold">Keyboard shortcuts</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys} className="contents">
              <dt className="font-mono text-zinc-700 dark:text-zinc-300">{keys}</dt>
              <dd className="text-zinc-600 dark:text-zinc-400">{action}</dd>
            </div>
          ))}
        </dl>
        <button type="button" onClick={onClose} className="mt-4 text-sm underline underline-offset-2">
          Close
        </button>
      </div>
    </div>
  );
}
