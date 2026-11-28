import type { ParsedRace } from "@/lib/track";
import { haversineM } from "@/lib/geo";
import { buildTrack, TrackParseError, type TimedSample } from "./buildTrack";

/** GPX exports carry positions and times but no distance, so distance is summed from the GPS points. */
export function parseGpxFile(gpxText: string): ParsedRace {
  const doc = new DOMParser().parseFromString(gpxText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0 || doc.documentElement.localName !== "gpx") {
    throw new TrackParseError("This is not a .gpx file.");
  }

  const trackPoints = Array.from(doc.getElementsByTagName("trkpt"));
  if (trackPoints.length > 0 && doc.getElementsByTagName("time").length === 0) {
    throw new TrackParseError(
      "This GPX has a course but no timestamps, so it looks like a route export. Export the recorded activity instead.",
    );
  }

  const samples: TimedSample[] = [];
  let previous: { lat: number; lon: number; distanceM: number } | undefined;
  for (const trackPoint of trackPoints) {
    const lat = Number(trackPoint.getAttribute("lat"));
    const lon = Number(trackPoint.getAttribute("lon"));
    const timeText = trackPoint.getElementsByTagName("time")[0]?.textContent;
    const timeMs = timeText ? Date.parse(timeText) : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Number.isNaN(timeMs)) continue;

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

/**
 * Sensor values live in vendor extensions whose namespace prefix varies by exporter
 * (gpxtpx:hr, ns3:hr, ...), so match on the unprefixed name.
 */
function numberFromChild(trackPoint: Element, localName: string): number | undefined {
  const child = Array.from(trackPoint.getElementsByTagName("*")).find((el) => el.localName === localName);
  const value = child?.textContent == null ? NaN : Number(child.textContent);
  return Number.isFinite(value) ? value : undefined;
}
