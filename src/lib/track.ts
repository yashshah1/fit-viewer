export type TrackPoint = {
  elapsedSec: number;
  distanceM: number;
  lat?: number;
  lon?: number;
  altitudeM?: number;
  /** The watch's own speed, which reads zero while standing even as GPS drift adds distance. */
  speedMps?: number;
  heartRateBpm?: number;
  powerW?: number;
  /** Steps per minute, counting both feet. */
  cadenceSpm?: number;
  /** Ground covered by one step. */
  stepLengthM?: number;
  /** How long each foot stays on the ground; it grows as a runner tires. */
  groundContactMs?: number;
};

/** Seconds from the first sample in the file. */
export type TimeSpan = { startSec: number; endSec: number };

export type Gait = "run" | "hike" | "stand";
export type GaitSpan = TimeSpan & { gait: Gait };

export type ParsedRace = {
  track: TrackPoint[];
  /** Clock time of the first sample, in epoch milliseconds. */
  startMs: number;
  /** Laps as the watch recorded them, manual or automatic; empty for GPX. */
  laps: TimeSpan[];
  /** The watch's own run/walk/stand detection; empty for GPX and watches without it. */
  gaitSpans: GaitSpan[];
  /**
   * Top of each heart-rate zone from the watch's settings, starting with the time below Z1;
   * a reading equal to a boundary is in the zone above. Empty for GPX.
   */
  hrZoneBoundariesBpm: number[];
  /** The watch's calorie estimate for the whole activity; missing for GPX or when the watch recorded none. */
  totalKcal?: number;
};
