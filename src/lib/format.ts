export function formatDuration(totalSec: number): string {
  const roundedSec = Math.round(Math.abs(totalSec));
  const hours = Math.floor(roundedSec / 3600);
  const minutes = Math.floor((roundedSec % 3600) / 60);
  const seconds = String(roundedSec % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** For totals spanning hours, where seconds are noise. */
export function formatHoursMinutes(totalSec: number): string {
  const totalMinutes = Math.round(totalSec / 60);
  return `${Math.floor(totalMinutes / 60)}:${String(totalMinutes % 60).padStart(2, "0")}`;
}
