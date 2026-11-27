import { Encoder, Profile, type FileIdMesg, type RecordMesg } from "@garmin/fitsdk";
import { describe, expect, it } from "vitest";
import { TrackParseError } from "./buildTrack";
import { parseFitFile } from "./parseFitFile";

const START = new Date("2026-04-20T13:00:00Z");
const DEGREES_TO_SEMICIRCLES = 2 ** 31 / 180;

type SyntheticRecord = {
  offsetSec: number;
  distanceM?: number;
  lat?: number;
  lon?: number;
  heartRateBpm?: number;
  cadencePerLeg?: number;
};

function encodeActivity(records: SyntheticRecord[]): ArrayBuffer {
  const encoder = new Encoder();
  const fileId: FileIdMesg = {
    manufacturer: "development",
    product: 1,
    timeCreated: START,
    type: "activity",
  };
  encoder.onMesg(Profile.MesgNum.FILE_ID, fileId);
  for (const record of records) {
    const recordMesg: RecordMesg = {
      timestamp: new Date(START.getTime() + record.offsetSec * 1000),
      distance: record.distanceM,
      positionLat: record.lat == null ? undefined : Math.round(record.lat * DEGREES_TO_SEMICIRCLES),
      positionLong: record.lon == null ? undefined : Math.round(record.lon * DEGREES_TO_SEMICIRCLES),
      heartRate: record.heartRateBpm,
      cadence: record.cadencePerLeg,
    };
    encoder.onMesg(Profile.MesgNum.RECORD, recordMesg);
  }
  const bytes = encoder.close();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe("parseFitFile", () => {
  it("converts records to elapsed seconds, metres and degrees", () => {
    const { track } = parseFitFile(
      encodeActivity([
        { offsetSec: 0, distanceM: 0, lat: 42.36, lon: -71.06 },
        { offsetSec: 5, distanceM: 16.5, lat: 42.3601, lon: -71.0601 },
      ]),
    );

    expect(track).toHaveLength(2);
    expect(track[1].elapsedSec).toBe(5);
    expect(track[1].distanceM).toBeCloseTo(16.5, 2);
    expect(track[1].lat).toBeCloseTo(42.3601, 6);
    expect(track[1].lon).toBeCloseTo(-71.0601, 6);
  });

  it("reads heart rate and doubles per-leg cadence into steps per minute", () => {
    const { track } = parseFitFile(
      encodeActivity([
        { offsetSec: 0, distanceM: 0, heartRateBpm: 140, cadencePerLeg: 90 },
        { offsetSec: 1, distanceM: 3 },
      ]),
    );

    expect(track[0]).toMatchObject({ heartRateBpm: 140, cadenceSpm: 180 });
    expect(track[1].heartRateBpm).toBeUndefined();
  });

  it("drops records without distance and keeps records without GPS", () => {
    const { track } = parseFitFile(
      encodeActivity([
        { offsetSec: 0, distanceM: 0, lat: 42.36, lon: -71.06 },
        { offsetSec: 1 },
        { offsetSec: 2, distanceM: 7 },
      ]),
    );

    expect(track.map((point) => point.elapsedSec)).toEqual([0, 2]);
    expect(track[1].lat).toBeUndefined();
  });

  it("never lets distance go backwards", () => {
    const { track } = parseFitFile(
      encodeActivity([
        { offsetSec: 0, distanceM: 0 },
        { offsetSec: 1, distanceM: 10 },
        { offsetSec: 2, distanceM: 9.5 },
        { offsetSec: 3, distanceM: 13 },
      ]),
    );

    expect(track.map((point) => point.distanceM)).toEqual([0, 10, 10, 13]);
  });

  it("rejects files that are not .fit", () => {
    const notFit = new TextEncoder().encode("hello, this is not a fit file").buffer as ArrayBuffer;
    expect(() => parseFitFile(notFit)).toThrow(TrackParseError);
  });
});
