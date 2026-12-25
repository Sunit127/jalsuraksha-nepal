import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Lets the iPhone app ask for its crew's new missions with the phone locked,
 * when the sign-in (one-hour tokens, renewed by the page) cannot be used. It
 * only says who is asking: role and team are checked again on every request.
 */
const VALID_MS = 30 * 86_400_000;

function sign(payload: string): Buffer {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY missing");
  return createHmac("sha256", secret).update(`mission-notices:v1:${payload}`).digest();
}

export function createMissionKey(userId: string, now = Date.now()): string {
  const payload = `${userId}.${now + VALID_MS}`;
  return `${payload}.${sign(payload).toString("base64url")}`;
}

/** The user the key was made for; null when forged or expired. */
export function readMissionKey(key: string, now = Date.now()): string | null {
  const [userId, expires, signature, ...rest] = key.split(".");
  if (!userId || !expires || !signature || rest.length) return null;
  const given = Buffer.from(signature, "base64url");
  const expected = sign(`${userId}.${expires}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Number(expires) > now ? userId : null;
}
