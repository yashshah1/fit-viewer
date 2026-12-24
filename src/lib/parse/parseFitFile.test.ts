import { Encoder, Profile, type EventMesg, type FileIdMesg, type RecordMesg, type SplitMesg } from "@garmin/fitsdk";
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
  stepLengthMm?: number;
  groundContactMs?: number;
};

function encodeActivity(records: SyntheticRecord[], splits: SplitMesg[] = [], events: EventMesg[] = []): ArrayBuffer {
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
      stepLength: record.stepLengthMm,
      stanceTime: record.groundContactMs,
    };
    encoder.onMesg(Profile.MesgNum.RECORD, recordMesg);
  }
  for (const split of splits) encoder.onMesg(Profile.MesgNum.SPLIT, split);
  for (const event of events) encoder.onMesg(Profile.MesgNum.EVENT, event);
  const bytes = encoder.close();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function timerEvent(offsetSec: number, eventType: "start" | "stop" | "stopAll"): EventMesg {
  return { timestamp: new Date(START.getTime() + offsetSec * 1000), event: "timer", eventType };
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

  it("reads running form, treating the zeros a watch logs while standing as no reading", () => {
    const { track } = parseFitFile(
      encodeActivity([
        { offsetSec: 0, distanceM: 0, stepLengthMm: 1270, groundContactMs: 219 },
        { offsetSec: 1, distanceM: 3, stepLengthMm: 0, groundContactMs: 0 },
      ]),
    );

    expect(track[0]).toMatchObject({ stepLengthM: 1.27, groundContactMs: 219 });
    expect(track[1].stepLengthM).toBeUndefined();
    expect(track[1].groundContactMs).toBeUndefined();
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

  it("reads the watch's run/walk/stand detection and skips other split types", () => {
    const at = (offsetSec: number) => new Date(START.getTime() + offsetSec * 1000);
    const { gaitSpans } = parseFitFile(
      encodeActivity(
        [
          { offsetSec: 0, distanceM: 0 },
          { offsetSec: 300, distanceM: 1000 },
        ],
        [
          { splitType: "intervalActive", startTime: at(0), totalElapsedTime: 300 },
          { splitType: "rwdRun", startTime: at(0), totalElapsedTime: 200 },
          { splitType: "rwdWalk", startTime: at(200), totalElapsedTime: 90 },
          { splitType: "rwdStand", startTime: at(290), totalElapsedTime: 10 },
        ],
      ),
    );

    expect(gaitSpans).toEqual([
      { gait: "run", startSec: 0, endSec: 200 },
      { gait: "hike", startSec: 200, endSec: 290 },
      { gait: "stand", startSec: 290, endSec: 300 },
    ]);
  });

  it("drops a few seconds recorded after the watch was stopped and restarted", () => {
    const { track } = parseFitFile(
      encodeActivity(
        [
          { offsetSec: 0, distanceM: 0 },
          { offsetSec: 600, distanceM: 2000 },
          { offsetSec: 1200, distanceM: 2005 },
          { offsetSec: 1207, distanceM: 2010 },
        ],
        [],
        [
          timerEvent(0, "start"),
          timerEvent(600, "stopAll"),
          timerEvent(1200, "start"),
          timerEvent(1207, "stopAll"),
        ],
      ),
    );

    expect(track.map((point) => point.elapsedSec)).toEqual([0, 600]);
  });

  it("keeps running recorded after a mid-race pause", () => {
    const { track } = parseFitFile(
      encodeActivity(
        [
          { offsetSec: 0, distanceM: 0 },
          { offsetSec: 600, distanceM: 2000 },
          { offsetSec: 700, distanceM: 2000 },
          { offsetSec: 1300, distanceM: 4000 },
        ],
        [],
        [timerEvent(0, "start"), timerEvent(600, "stop"), timerEvent(700, "start"), timerEvent(1300, "stopAll")],
      ),
    );

    expect(track.at(-1)?.elapsedSec).toBe(1300);
  });

  it("rejects files that are not .fit", () => {
    const notFit = new TextEncoder().encode("hello, this is not a fit file").buffer as ArrayBuffer;
    expect(() => parseFitFile(notFit)).toThrow(TrackParseError);
  });
});
