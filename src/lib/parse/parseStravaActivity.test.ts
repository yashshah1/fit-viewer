import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeRace } from "@/lib/analysis/analyzeRace";
import type { StravaActivityPayload, StravaStreams } from "@/lib/strava/types";
import { TrackParseError } from "./buildTrack";
import { parseStravaActivity } from "./parseStravaActivity";
import { parseTrackFile } from "./parseTrackFile";

function payload(streams: StravaStreams, sportType = "Run", laps: StravaActivityPayload["laps"] = []) {
  return {
    activity: { id: 1, name: "Test", startDate: "2026-04-20T13:00:00Z", sportType },
    streams,
    laps,
  } satisfies StravaActivityPayload;
}

const BASE_STREAMS = { time: [0, 10, 20, 30], distance: [0, 30, 60, 90] };

describe("parseStravaActivity", () => {
  it("maps each stream onto the matching track field", () => {
    const { track, gaitSpans, hrZoneBoundariesBpm } = parseStravaActivity(
      payload({
        ...BASE_STREAMS,
        latlng: [[42, -71], [42.001, -71], [42.002, -71], [42.003, -71]],
        altitude: [12, 13, 14, 15],
        heartrate: [140, 150, 155, 160],
        watts: [250, 260, 270, 280],
        velocity_smooth: [3, 3.1, 3.2, 3.3],
      }),
    );

    expect(track.map((point) => point.elapsedSec)).toEqual([0, 10, 20, 30]);
    expect(track[2]).toMatchObject({
      distanceM: 60,
      lat: 42.002,
      lon: -71,
      altitudeM: 14,
      heartRateBpm: 155,
      powerW: 270,
      speedMps: 3.2,
    });
    expect(gaitSpans).toEqual([]);
    expect(hrZoneBoundariesBpm).toEqual([]);
  });

  it("doubles cadence for runs but not for rides", () => {
    const streams = { ...BASE_STREAMS, cadence: [88, 89, 90, 91] };
    expect(parseStravaActivity(payload(streams, "TrailRun")).track[0].cadenceSpm).toBe(176);
    expect(parseStravaActivity(payload(streams, "Ride")).track[0].cadenceSpm).toBe(88);
  });

  it("leaves fields undefined when their stream or entry is missing", () => {
    const { track } = parseStravaActivity(
      payload({ ...BASE_STREAMS, heartrate: [140, null as unknown as number, 150, 151] }),
    );

    expect(track[1].heartRateBpm).toBeUndefined();
    expect(track[0]).toMatchObject({ lat: undefined, lon: undefined, altitudeM: undefined, cadenceSpm: undefined });
  });

  it("turns lap indexes into spans counted from the first sample", () => {
    const streams = { time: [5, 15, 25, 35], distance: [0, 30, 60, 90] };
    const laps = [
      { startIndex: 0, endIndex: 2 },
      { startIndex: 2, endIndex: 9 },
    ];
    const parsed = parseStravaActivity(payload(streams, "Run", laps));

    expect(parsed.track[0].elapsedSec).toBe(0);
    expect(parsed.laps).toEqual([
      { startSec: 0, endSec: 20 },
      { startSec: 20, endSec: 30 },
    ]);
  });

  it("rejects a manual activity with no streams", () => {
    expect(() => parseStravaActivity(payload({}))).toThrow(TrackParseError);
    expect(() => parseStravaActivity(payload({ time: [0, 10] }))).toThrow("This activity has no recorded track.");
  });
});

const VICTORIA = "Victoria Half 1:28:56 PB";
const hasVictoriaFiles = existsSync(`fixtures/${VICTORIA}.strava.json`) && existsSync(`fixtures/${VICTORIA}.fit`);

it.skipIf(!hasVictoriaFiles)("analyzes the Victoria half from Strava like its .fit file", () => {
  const strava = parseStravaActivity(JSON.parse(readFileSync(`fixtures/${VICTORIA}.strava.json`, "utf8")));
  const fitBytes = readFileSync(`fixtures/${VICTORIA}.fit`);
  const fitBuffer = fitBytes.buffer.slice(fitBytes.byteOffset, fitBytes.byteOffset + fitBytes.byteLength) as ArrayBuffer;
  const fit = parseTrackFile(`${VICTORIA}.fit`, fitBuffer);

  const fromStrava = analyzeRace(strava.track, "half", "watch");
  const fromFit = analyzeRace(fit.track, "half", "watch");
  const fastest5kSec = (analysis: typeof fromFit) => analysis.segments.find((s) => s.id === "fastest-5k")!.durationSec;

  expect(Math.abs(fastest5kSec(fromStrava) - fastest5kSec(fromFit))).toBeLessThan(5);
  expect(Math.abs(fromStrava.halves!.first.durationSec - fromFit.halves!.first.durationSec)).toBeLessThan(5);
  expect(Math.abs(fromStrava.halves!.second.durationSec - fromFit.halves!.second.durationSec)).toBeLessThan(5);
});
