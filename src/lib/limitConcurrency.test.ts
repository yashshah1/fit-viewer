import { describe, expect, it } from "vitest";
import { limitConcurrency } from "./limitConcurrency";

describe("limitConcurrency", () => {
  it("runs everything in order, never more than the limit at once", async () => {
    const run = limitConcurrency(3);
    const started: number[] = [];
    let running = 0;
    let mostRunning = 0;
    const results = await Promise.all(
      [0, 1, 2, 3, 4, 5, 6].map((item) =>
        run(async () => {
          started.push(item);
          mostRunning = Math.max(mostRunning, ++running);
          await new Promise((resolve) => setTimeout(resolve, 1));
          running--;
          return item * 10;
        }),
      ),
    );

    expect(started).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(results).toEqual([0, 10, 20, 30, 40, 50, 60]);
    expect(mostRunning).toBe(3);
  });

  it("carries on after a task fails", async () => {
    const run = limitConcurrency(1);
    const failing = run(() => Promise.reject(new Error("no"))).catch((error: Error) => error.message);

    expect(await run(async () => "yes")).toBe("yes");
    expect(await failing).toBe("no");
  });
});
