import type { Position } from "@/lib/geo";
import { TrackParseError } from "./buildTrack";

export function readGpxDocument(gpxText: string): Document {
  const doc = new DOMParser().parseFromString(gpxText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0 || doc.documentElement.localName !== "gpx") {
    throw new TrackParseError("This is not a .gpx file.");
  }
  return doc;
}

/** Route planners export a course as either a track or a route, so take whichever the file has. */
export function gpxPointElements(doc: Document): Element[] {
  const trackPoints = Array.from(doc.getElementsByTagName("trkpt"));
  return trackPoints.length > 0 ? trackPoints : Array.from(doc.getElementsByTagName("rtept"));
}

export function pointPosition(point: Element): Position | null {
  const lat = Number(point.getAttribute("lat"));
  const lon = Number(point.getAttribute("lon"));
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** A course planned in a route tool has no point times; some still stamp the file's creation time in `<metadata>`. */
export function isCourseFile(doc: Document): boolean {
  const points = gpxPointElements(doc);
  return points.length > 0 && points.every((point) => point.getElementsByTagName("time").length === 0);
}

export function gpxName(doc: Document): string | null {
  return doc.getElementsByTagName("name")[0]?.textContent?.trim() || null;
}

/**
 * Sensor values live in vendor extensions whose namespace prefix varies by exporter
 * (gpxtpx:hr, ns3:hr, ...), so match on the unprefixed name.
 */
export function numberFromChild(point: Element, localName: string): number | undefined {
  const child = Array.from(point.getElementsByTagName("*")).find((el) => el.localName === localName);
  const value = child?.textContent == null ? NaN : Number(child.textContent);
  return Number.isFinite(value) ? value : undefined;
}
