export type TrackPoint = {
  elapsedSec: number;
  distanceM: number;
  lat?: number;
  lon?: number;
  altitudeM?: number;
  heartRateBpm?: number;
  powerW?: number;
  /** Steps per minute, counting both feet. */
  cadenceSpm?: number;
};

/** Seconds from the first sample in the file. */
export type TimeSpan = { startSec: number; endSec: number };

export type ParsedRace = {
  track: TrackPoint[];
  /** Laps as the watch recorded them, manual or automatic; empty for GPX. */
  laps: TimeSpan[];
};
