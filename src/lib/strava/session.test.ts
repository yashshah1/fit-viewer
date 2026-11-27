import { describe, expect, it } from "vitest";
import { openSession, sealSession, type StravaSession } from "./session";

const SECRET = Buffer.alloc(32, 7).toString("base64");
const OTHER_SECRET = Buffer.alloc(32, 8).toString("base64");

const session: StravaSession = {
  accessToken: "access-123",
  refreshToken: "refresh-456",
  expiresAt: 1_800_000_000,
  athlete: { id: 42, firstname: "Ada" },
};

describe("strava session cookie", () => {
  it("opens what it sealed", async () => {
    const sealed = await sealSession(session, SECRET);
    expect(await openSession(sealed, SECRET)).toEqual(session);
  });

  it("uses a fresh IV for every seal", async () => {
    expect(await sealSession(session, SECRET)).not.toBe(await sealSession(session, SECRET));
  });

  it("rejects tampered ciphertext", async () => {
    const bytes = Buffer.from(await sealSession(session, SECRET), "base64url");
    bytes[bytes.length - 1] ^= 1;
    expect(await openSession(bytes.toString("base64url"), SECRET)).toBeNull();
  });

  it("rejects a cookie sealed with another secret", async () => {
    const sealed = await sealSession(session, OTHER_SECRET);
    expect(await openSession(sealed, SECRET)).toBeNull();
  });

  it("rejects missing and garbage input", async () => {
    expect(await openSession(undefined, SECRET)).toBeNull();
    expect(await openSession("", SECRET)).toBeNull();
    expect(await openSession("not a cookie", SECRET)).toBeNull();
    expect(await openSession("abc", SECRET)).toBeNull();
  });

  it("returns null rather than throwing when the secret is missing", async () => {
    const sealed = await sealSession(session, SECRET);
    expect(await openSession(sealed, undefined)).toBeNull();
  });
});
