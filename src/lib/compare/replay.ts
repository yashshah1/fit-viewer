/** How many race seconds pass each second of a replay. */
export const REPLAY_SPEEDS = [10, 30, 60, 120, 300, 600, 1200] as const;

/** Long enough to follow the lead changing hands, short enough to watch to the end. */
const COMFORTABLE_REPLAY_SEC = 45;

/** The speed that plays a race of this length in about 45 seconds, whether it's a beer mile or a 50-miler. */
export function defaultReplaySpeed(raceSec: number): number {
  const wanted = raceSec / COMFORTABLE_REPLAY_SEC;
  const ratioGap = (speed: number) => Math.abs(Math.log(speed / wanted));
  return REPLAY_SPEEDS.reduce((closest, speed) => (ratioGap(speed) < ratioGap(closest) ? speed : closest), REPLAY_SPEEDS[0] as number);
}
