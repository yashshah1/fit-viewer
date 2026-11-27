export function formatDuration(totalSec: number): string {
  const roundedSec = Math.round(Math.abs(totalSec));
  const hours = Math.floor(roundedSec / 3600);
  const minutes = Math.floor((roundedSec % 3600) / 60);
  const seconds = String(roundedSec % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

export function formatPace(secPerKm: number): string {
  return `${formatDuration(secPerKm)} /km`;
}

export function formatKm(distanceM: number, digits = 2): string {
  return (distanceM / 1000).toFixed(digits);
}
