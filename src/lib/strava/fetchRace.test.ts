import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStravaRace, parseActivityIds, stravaLoadError } from "./fetchRace";
import type { StravaActivityPayload } from "./types";

const payload: StravaActivityPayload = {
  activity: { id: 1, name: "Morning Run", startDate: "2026-05-01T15:00:00Z", sportType: "Run" },
  streams: { time: [0, 10, 20], distance: [0, 40, 80], latlng: [[48.42, -123.37], [48.4204, -123.37], [48.4208, -123.37]] },
  laps: [],
};
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("parseActivityIds", () => {
  it("keeps the ids in order, once each, and drops the rest", () => {
    expect(parseActivityIds("12,34,12,x,-5,56")).toEqual([12, 34, 56]);
    expect(parseActivityIds(null)).toEqual([]);
  });
});

describe("fetchStravaRace", () => {
  it("reads an activity once, however many places ask for it", async () => {
    const fetchMock = vi.fn(async () => answer(payload));
    vi.stubGlobal("fetch", fetchMock);

    const [first, second] = await Promise.all([fetchStravaRace(1), fetchStravaRace(1)]);

    expect(first).toBe(second);
    expect(await fetchStravaRace(1)).toBe(first);
    expect(first).toMatchObject({ name: "Morning Run", stravaActivityId: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failure", async () => {
    const limited = { error: "rate-limited", message: "Too many requests." };
    const fetchMock = vi.fn().mockResolvedValueOnce(answer(limited, 429)).mockResolvedValueOnce(answer(payload));
    vi.stubGlobal("fetch", fetchMock);

    const error = await fetchStravaRace(2).catch((caught) => caught);

    expect(stravaLoadError(error)).toEqual({ message: "Too many requests.", needsReconnect: false });
    expect(await fetchStravaRace(2)).toMatchObject({ stravaActivityId: 2 });
  });
});
