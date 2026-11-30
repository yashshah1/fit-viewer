import { describe, expect, it } from "vitest";
import { stadiumWaypoints, trackAlong } from "@/lib/compare/testRoutes";
import { haversineM } from "@/lib/geo";
import type { TrackPoint } from "@/lib/track";
import { positionAtDistance, timeAtDistance } from "./interpolate";
import { inTrackMetres, locateOnTrack } from "./trackRace";

const SEC_PER_KM = 220;

/** 12.5 laps at a steady pace, with the watch reading 4% long, as GPS does on a track. */
function track5000() {
  return trackAlong(stadiumWaypoints(12.5), { stepM: 4.5, secPerKm: SEC_PER_KM, watchScale: 1.04 });
}

function measureOnTrack(track: TrackPoint[], raceDistanceM: number) {
  const located = locateOnTrack(track, raceDistanceM);
  return located && inTrackMetres(located);
}

describe("locateOnTrack", () => {
  it("measures the race from 0 to 5000 m in track metres", () => {
    const measured = measureOnTrack(track5000(), 5000)!;

    expect(measured[0].distanceM).toBeCloseTo(0, -1);
    expect(measured.at(-1)!.distanceM).toBe(5000);
    expect(timeAtDistance(measured, 2000)).toBeCloseTo(2 * SEC_PER_KM, 0);
  });

  it("fills an opening stretch without GPS from the watch start to the first fix", () => {
    // The watch reads 30% short until GPS arrives, like the Twilight 5000.
    const full = track5000();
    const shortfallM = 0.3 * full.find((point) => point.elapsedSec >= 200)!.distanceM;
    const track = full.map((point) =>
      point.elapsedSec < 200
        ? { ...point, lat: undefined, lon: undefined, distanceM: point.distanceM * 0.7 }
        : { ...point, distanceM: point.distanceM - shortfallM },
    );
    const measured = measureOnTrack(track, 5000)!;

    expect(measured[0].distanceM).toBe(0);
    expect(measured.at(-1)!.distanceM).toBe(5000);
    expect(timeAtDistance(measured, 600)).toBeCloseTo(0.6 * SEC_PER_KM, 0);
    expect(timeAtDistance(measured, 4000)).toBeCloseTo(4 * SEC_PER_KM, 0);
    for (let index = 1; index < measured.length; index++) {
      expect(measured[index].distanceM).toBeGreaterThanOrEqual(measured[index - 1].distanceM);
    }
  });

  it("puts samples without GPS where the runner was on the track", () => {
    const full = track5000();
    const track = full.map((point) => (point.elapsedSec < 200 ? { ...point, lat: undefined, lon: undefined } : point));
    const placed = locateOnTrack(track, 5000)!.track;

    expect(placed.every((point) => point.lat != null && point.lon != null)).toBe(true);
    for (const sampleIndex of [20, 80, 150]) {
      const [lat, lon] = positionAtDistance(placed, placed[sampleIndex].distanceM)!;
      expect(haversineM({ lat, lon }, { lat: full[sampleIndex].lat, lon: full[sampleIndex].lon })).toBeLessThan(3);
    }
  });

  it("returns null for a run that wasn't on a track", () => {
    expect(measureOnTrack(trackAlong([{ x: 0, y: 0 }, { x: 5000, y: 0 }]), 5000)).toBeNull();
  });
});
