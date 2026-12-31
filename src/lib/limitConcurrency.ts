/** Runs tasks handed to it at most `limit` at a time, the rest waiting their turn in order. */
export function limitConcurrency(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function run<Result>(task: () => Promise<Result>): Promise<Result> {
    // A finishing task passes its place straight to the next in line, so nobody can slip in between.
    if (running >= limit) await new Promise<void>((takePlace) => waiting.push(takePlace));
    else running++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
