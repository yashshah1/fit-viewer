/** What the `strava_session` cookie holds; there's no database, so the tokens live here. */
export type StravaSession = {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds when the access token stops working. */
  expiresAt: number;
  athlete: { id: number; firstname: string };
};

export const SESSION_COOKIE_NAME = "strava_session";

export function cookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax",
    // Browsers drop Secure cookies on http://localhost, so only production gets it.
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSec,
  } as const;
}

export const SESSION_COOKIE_OPTIONS = cookieOptions(180 * 24 * 60 * 60);

const IV_BYTES = 12;

export async function sealSession(session: StravaSession, secret = process.env.SESSION_SECRET): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify(session));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importKey(secret), plaintext);
  return Buffer.concat([iv, new Uint8Array(ciphertext)]).toString("base64url");
}

/** Returns null for anything that doesn't decrypt, since the cookie comes from the browser and may be stale or edited. */
export async function openSession(sealed: string | undefined, secret = process.env.SESSION_SECRET): Promise<StravaSession | null> {
  if (!sealed) return null;
  try {
    const bytes = new Uint8Array(Buffer.from(sealed, "base64url"));
    const iv = bytes.slice(0, IV_BYTES);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await importKey(secret), bytes.slice(IV_BYTES));
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    return null;
  }
}

function importKey(secret: string | undefined): Promise<CryptoKey> {
  const keyBytes = new Uint8Array(Buffer.from(secret ?? "", "base64"));
  if (keyBytes.length !== 32) throw new Error("SESSION_SECRET must be 32 random bytes, base64-encoded.");
  return crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}
