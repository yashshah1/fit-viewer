import { describe, expect, it } from "vitest";
import { trackFromPace } from "@/lib/analysis/testTracks";
import type { TrackPoint } from "@/lib/track";
import { buildComparison } from "./comparison";
import { standingsAt } from "./standings";

const reference = trackFromPace(5000, () => 300);
const entrant = (id: string, track: TrackPoint[], against = reference) => ({ ...buildComparison(against, track, { name: id, label: id, referenceLabel: "This" }), id });
const orderAt = (clockSec: number, ...entrants: ReturnType<typeof entrant>[]) => standingsAt(reference, entrants, clockSec);

describe("standingsAt", () => {
  // Finishing in 1350 s and 1600 s against the open race's 1500 s.
  const fast = entrant("fast", trackFromPace(5000, () => 270));
  const slow = entrant("slow", trackFromPace(5000, () => 320));

  it("orders runners by how far they've got, with gaps in time to the leader", () => {
    const standings = orderAt(600, slow, fast);

    expect(standings.map(({ id }) => id)).toEqual(["fast", "open", "slow"]);
    // This race is at 2000 m, which the leader passed after 540 s; the slow one at 1875 m, passed after 506.25 s.
    expect(standings.map(({ behindSec }) => behindSec)).toEqual([0, expect.closeTo(60, 6), expect.closeTo(93.75, 6)]);
    expect(standings.every(({ finishedSec }) => finishedSec == null)).toBe(true);
  });

  it("changes the order when someone is overtaken", () => {
    // 4:30 /km for 2 km, then 6:00: 60 s up at 2 km, and caught at 3 km.
    const fader = entrant("fader", trackFromPace(5000, (distanceM) => (distanceM < 2000 ? 270 : 360)));

    expect(orderAt(600, fader)[0].id).toBe("fader");
    expect(orderAt(1300, fader)[0].id).toBe("open");
  });

  it("keeps finishers ahead of runners still out, with their finish times", () => {
    const [first, second, third] = orderAt(1550, slow, fast);

    expect(first).toEqual({ id: "fast", behindSec: 0, finishedSec: expect.closeTo(1350, 6) });
    expect(second).toEqual({ id: "open", behindSec: expect.closeTo(150, 6), finishedSec: expect.closeTo(1500, 6) });
    expect(third).toMatchObject({ id: "slow", finishedSec: null });
  });

  it("counts finish times from the start of the race, not of the watch", () => {
    const late = reference.map((point) => ({ ...point, elapsedSec: point.elapsedSec + 40 }));
    const standings = standingsAt(late, [entrant("fast", trackFromPace(5000, () => 270), late)], 1600);

    expect(standings.map(({ finishedSec }) => finishedSec)).toEqual([expect.closeTo(1350, 6), expect.closeTo(1500, 6)]);
  });

  it("leaves a race timed from partway out of an order timed from the start", () => {
    const shared = { ...slow, id: "shared", sharedRange: { startDistanceM: 0, endDistanceM: 3000 } };

    expect(orderAt(600, fast, shared).map(({ id }) => id)).toEqual(["fast", "open"]);
    expect(orderAt(600, shared).map(({ id }) => id)).toEqual(["open", "shared"]);
  });
});
