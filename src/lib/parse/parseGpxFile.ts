import type { ParsedRace } from "@/lib/track";
import { buildTrack, TrackParseError, type TimedSample } from "./buildTrack";

const EARTH_RADIUS_M = 6371008.8;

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
  return { track: buildTrack(samples).track, laps: [], gaitSpans: [], hrZoneBoundariesBpm: [] };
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

type LatLon = { lat: number; lon: number };

function haversineM(from: LatLon, to: LatLon): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(to.lat - from.lat);
  const dLon = toRadians(to.lon - from.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}
