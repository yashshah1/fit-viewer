import type { Position } from "./geometry.mts";

export type CourseGpx = {
  name: string;
  /** Free text naming the course year and source; kept in GPX `<desc>`. */
  description: string;
  copyrightAuthor: string | null;
  licenseUrl: string | null;
  sourceUrl: string | null;
  path: Position[];
};

export type ParsedGpx = CourseGpx & { hasTimestamps: boolean };

/** OSM stores 7 decimal places; more would invent precision. */
const COORDINATE_DECIMALS = 7;

export function writeGpx(course: CourseGpx): string {
  const copyright = course.copyrightAuthor
    ? `    <copyright author="${escapeXml(course.copyrightAuthor)}">\n` +
      (course.licenseUrl ? `      <license>${escapeXml(course.licenseUrl)}</license>\n` : "") +
      `    </copyright>\n`
    : "";
  const link = course.sourceUrl ? `    <link href="${escapeXml(course.sourceUrl)}"><text>Source</text></link>\n` : "";
  const points = course.path
    .map(({ lat, lon }) => `      <trkpt lat="${lat.toFixed(COORDINATE_DECIMALS)}" lon="${lon.toFixed(COORDINATE_DECIMALS)}"/>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="fit-viewer scripts/courses" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(course.name)}</name>
    <desc>${escapeXml(course.description)}</desc>
${copyright}${link}  </metadata>
  <trk>
    <name>${escapeXml(course.name)}</name>
    <trkseg>
${points}
    </trkseg>
  </trk>
</gpx>
`;
}

/** Reads any GPX with a track, not just ours, so user-supplied courses go through the same checks. */
export function parseGpx(xml: string): ParsedGpx {
  const metadata = xml.match(/<metadata>([\s\S]*?)<\/metadata>/)?.[1] ?? "";
  const path = [...xml.matchAll(/<trkpt\b([^>]*)>/g)].map(([, attributes]) => ({
    lat: Number(attributes.match(/\blat="([^"]+)"/)?.[1]),
    lon: Number(attributes.match(/\blon="([^"]+)"/)?.[1]),
  }));
  const track = xml.match(/<trk>([\s\S]*?)<\/trk>/)?.[1] ?? "";
  return {
    name: unescapeXml(metadata.match(/<name>([\s\S]*?)<\/name>/)?.[1] ?? ""),
    description: unescapeXml(metadata.match(/<desc>([\s\S]*?)<\/desc>/)?.[1] ?? ""),
    copyrightAuthor: unescapeOptional(metadata.match(/<copyright author="([^"]*)"/)?.[1]),
    licenseUrl: unescapeOptional(metadata.match(/<license>([\s\S]*?)<\/license>/)?.[1]),
    sourceUrl: unescapeOptional(metadata.match(/<link href="([^"]*)"/)?.[1]),
    path,
    hasTimestamps: /<time>/.test(track),
  };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function unescapeXml(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").trim();
}

function unescapeOptional(text: string | undefined): string | null {
  return text == null ? null : unescapeXml(text);
}
