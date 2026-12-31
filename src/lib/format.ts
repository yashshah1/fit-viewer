export function formatDuration(totalSec: number): string {
  const roundedSec = Math.round(Math.abs(totalSec));
  const hours = Math.floor(roundedSec / 3600);
  const minutes = Math.floor((roundedSec % 3600) / 60);
  const seconds = String(roundedSec % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** A difference between two times, "+" when the other was slower. */
export function formatGap(gapSec: number): string {
  const roundedSec = Math.round(gapSec);
  if (roundedSec === 0) return "0:00";
  return `${roundedSec < 0 ? "−" : "+"}${formatDuration(roundedSec)}`;
}

/** For totals spanning hours, where seconds are noise. */
export function formatHoursMinutes(totalSec: number): string {
  const totalMinutes = Math.round(totalSec / 60);
  return `${Math.floor(totalMinutes / 60)}:${String(totalMinutes % 60).padStart(2, "0")}`;
}

/** Reads "1:28:56", "88:56" or "5340" as seconds; null when it isn't a time. */
export function parseDuration(text: string): number | null {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  return parts.map(Number).reduce((totalSec, part) => totalSec * 60 + part, 0);
}
