import type { ParsedRace } from "@/lib/track";
import { haversineM } from "@/lib/geo";
import { buildTrack, TrackParseError, type TimedSample } from "./buildTrack";
import { isCourseFile, numberFromChild, pointPosition, readGpxDocument } from "./gpxDocument";

/** GPX exports carry positions and times but no distance, so distance is summed from the GPS points. */
export function parseGpxFile(gpxText: string): ParsedRace {
  const doc = readGpxDocument(gpxText);
  if (isCourseFile(doc)) {
    throw new TrackParseError(
      "This is a course file, not a recorded run. Load your race, then use this file to correct its distance.",
    );
  }

  const trackPoints = Array.from(doc.getElementsByTagName("trkpt"));

  const samples: TimedSample[] = [];
  let previous: { lat: number; lon: number; distanceM: number } | undefined;
  for (const trackPoint of trackPoints) {
    const position = pointPosition(trackPoint);
    const timeText = trackPoint.getElementsByTagName("time")[0]?.textContent;
    const timeMs = timeText ? Date.parse(timeText) : NaN;
    if (!position || Number.isNaN(timeMs)) continue;
    const { lat, lon } = position;

    const distanceM = previous ? previous.distanceM + haversineM(previous, { lat, lon }) : 0;
    const cadencePerLeg = numberFromChild(trackPoint, "cad");
    samples.push({
      timeMs,
      distanceM,
      lat,
      lon,
      altitudeM: numberFromChild(trackPoint, "ele"),
      heartRateBpm: numberFromChild(trackPoint, "hr"),
      powerW: numberFromChild(trackPoint, "power"),
      cadenceSpm: cadencePerLeg == null ? undefined : cadencePerLeg * 2,
    });
    previous = { lat, lon, distanceM };
  }
  const { track, startMs } = buildTrack(samples);
  return { track, startMs, laps: [], gaitSpans: [], hrZoneBoundariesBpm: [] };
}
