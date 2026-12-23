/**
 * Fixed-window rate limiter.
 *
 * With Upstash Redis configured (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN,
 * or the KV_REST_API_URL + KV_REST_API_TOKEN names Vercel's Upstash integration
 * sets), every server instance shares one counter, so limits hold under the
 * burst of traffic a real flood brings. Without it, each instance counts on its
 * own (fine for development and small pilots).
 *
 * It fails open: if Redis is slow or down, the request is counted in memory
 * instead and never refused because of the limiter itself. An emergency app must
 * not turn a cache outage into blocked SOS calls.
 */
type Result = { ok: boolean; retryAfterS: number };
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const REDIS_TIMEOUT_MS = 800;

export function sharedRateLimitConfigured(): boolean {
  return Boolean(REDIS_URL && REDIS_TOKEN);
}

/** In-memory counter for this server instance. */
export function rateLimitLocal(key: string, limit: number, windowMs: number, now = Date.now()): Result {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return { ok: true, retryAfterS: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) return { ok: false, retryAfterS: Math.ceil((bucket.resetAt - now) / 1000) };
  return { ok: true, retryAfterS: 0 };
}

/** Shared counter in Upstash Redis (REST pipeline: INCR, set expiry once, read TTL). */
async function rateLimitRedis(key: string, limit: number, windowMs: number, fetchImpl: typeof fetch): Promise<Result> {
  const redisKey = `rl:${key}`;
  const res = await fetchImpl(`${REDIS_URL!.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      ["INCR", redisKey],
      ["PEXPIRE", redisKey, String(windowMs), "NX"],
      ["PTTL", redisKey],
    ]),
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash responded ${res.status}`);
  const [incr, , ttl] = (await res.json()) as { result?: number; error?: string }[];
  if (typeof incr?.result !== "number") throw new Error(incr?.error ?? "Unexpected Upstash response");
  const count = incr.result;
  if (count > limit) {
    const ms = typeof ttl?.result === "number" && ttl.result > 0 ? ttl.result : windowMs;
    return { ok: false, retryAfterS: Math.ceil(ms / 1000) };
  }
  return { ok: true, retryAfterS: 0 };
}

let warned = false;

export async function rateLimit(key: string, limit: number, windowMs: number, fetchImpl: typeof fetch = fetch): Promise<Result> {
  if (!sharedRateLimitConfigured()) return rateLimitLocal(key, limit, windowMs);
  try {
    return await rateLimitRedis(key, limit, windowMs, fetchImpl);
  } catch (error) {
    if (!warned) {
      warned = true;
      console.error("[rate-limit] shared store unavailable, counting per instance", error instanceof Error ? error.message : error);
    }
    return rateLimitLocal(key, limit, windowMs);
  }
}

export function clientIp(headers: Headers): string {
  return (
    headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}
