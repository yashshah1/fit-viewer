// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { TrackParseError } from "./buildTrack";
import { parseGpxFile } from "./parseGpxFile";

function gpx(trackPoints: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg>${trackPoints}</trkseg></trk>
</gpx>`;
}

describe("parseGpxFile", () => {
  it("sums distance between GPS points", () => {
    // 0.01 degrees of latitude is about 1112 m anywhere on Earth.
    const { track } = parseGpxFile(
      gpx(`
        <trkpt lat="42.00" lon="-71.00"><time>2026-04-20T13:00:00Z</time></trkpt>
        <trkpt lat="42.01" lon="-71.00"><time>2026-04-20T13:05:00Z</time></trkpt>
        <trkpt lat="42.02" lon="-71.00"><time>2026-04-20T13:10:00Z</time></trkpt>`),
    );

    expect(track.map((point) => point.elapsedSec)).toEqual([0, 300, 600]);
    expect(track[1].distanceM).toBeCloseTo(1112, 0);
    expect(track[2].distanceM).toBeCloseTo(2224, 0);
    expect(track[2].lat).toBe(42.02);
  });

  it("reads elevation and sensor extensions regardless of namespace prefix", () => {
    const { track } = parseGpxFile(`<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <trk><trkseg>
    <trkpt lat="42.00" lon="-71.00"><ele>12.5</ele><time>2026-04-20T13:00:00Z</time>
      <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>151</gpxtpx:hr><gpxtpx:cad>88</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions>
    </trkpt>
    <trkpt lat="42.01" lon="-71.00"><time>2026-04-20T13:05:00Z</time></trkpt>
  </trkseg></trk>
</gpx>`);

    expect(track[0]).toMatchObject({ altitudeM: 12.5, heartRateBpm: 151, cadenceSpm: 176 });
    expect(track[1].heartRateBpm).toBeUndefined();
  });

  it("skips points without a timestamp", () => {
    const { track } = parseGpxFile(
      gpx(`
        <trkpt lat="42.00" lon="-71.00"><time>2026-04-20T13:00:00Z</time></trkpt>
        <trkpt lat="42.005" lon="-71.00"></trkpt>
        <trkpt lat="42.01" lon="-71.00"><time>2026-04-20T13:05:00Z</time></trkpt>`),
    );

    expect(track).toHaveLength(2);
  });

  it("explains that a course file without point times isn't a recorded run", () => {
    const route = gpx(`<trkpt lat="42.00" lon="-71.00"></trkpt><trkpt lat="42.01" lon="-71.00"></trkpt>`);
    expect(() => parseGpxFile(route)).toThrow(/course file/);
  });

  it("recognises a course file even when its metadata carries a time", () => {
    const route = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Course</name><time>2022-06-20T14:35:35Z</time></metadata>
  <trk><trkseg><trkpt lat="42.00" lon="-71.00"></trkpt><trkpt lat="42.01" lon="-71.00"></trkpt></trkseg></trk>
</gpx>`;
    expect(() => parseGpxFile(route)).toThrow(/course file/);
  });

  it("rejects files that are not GPX", () => {
    expect(() => parseGpxFile("<kml></kml>")).toThrow(TrackParseError);
    expect(() => parseGpxFile("not xml at all <")).toThrow(TrackParseError);
  });
});
