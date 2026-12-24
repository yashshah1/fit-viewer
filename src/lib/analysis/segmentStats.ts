import { mean } from "@/lib/mean";
import type { TrackPoint } from "@/lib/track";
import { elevationChange } from "./elevation";
import { gradeAdjustedPace, type GradeProfile } from "./gap";
import type { Segment, SegmentStats, Span } from "./segment";

/** Everything the split table shows beyond time and pace, for any stretch of the race. */
export function segmentStats(track: TrackPoint[], span: Span, profile: GradeProfile | null): SegmentStats {
  const inside = track.filter((point) => point.elapsedSec >= span.startSec && point.elapsedSec <= span.endSec);
  const hasAltitude = inside.some((point) => point.altitudeM != null);
  const { ascentM, descentM } = elevationChange(inside);
  return {
    gapPaceSecPerKm: profile ? gradeAdjustedPace(profile, span) : undefined,
    avgHeartRateBpm: mean(inside.map((point) => point.heartRateBpm)),
    avgPowerW: mean(inside.map((point) => point.powerW)),
    // Watches log cadence 0 for many moving seconds (often while hiking), so zeros mean "no reading".
    avgCadenceSpm: mean(inside.map((point) => (point.cadenceSpm ? point.cadenceSpm : undefined))),
    avgStepLengthM: mean(inside.map((point) => point.stepLengthM)),
    avgGroundContactMs: mean(inside.map((point) => point.groundContactMs)),
    ascentM: hasAltitude ? ascentM : undefined,
    descentM: hasAltitude ? descentM : undefined,
  };
}

export function withStats(segments: Segment[], track: TrackPoint[], profile: GradeProfile | null): Segment[] {
  return segments.map((segment) => ({ ...segment, ...segmentStats(track, segment, profile) }));
}
