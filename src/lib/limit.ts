/** Tiny in-memory sliding-window rate limiter, keyed by client address. */
const hits = new Map<string, number[]>();

/** Hard cap on tracked keys, so a flood of addresses cannot grow memory without bound. */
export const MAX_KEYS = 10_000;

/**
 * The caller's address. Cloudflare sets CF-Connecting-IP itself (it replaces any value the browser
 * sends), so it is trusted first. Without it, only the LAST X-Forwarded-For hop is used: that one is
 * appended by our own reverse proxy, while earlier hops are whatever the client chose to send.
 */
export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf.slice(0, 64);
  const xff = req.headers.get("x-forwarded-for");
  const last = xff ? xff.split(",").map((s) => s.trim()).filter(Boolean).pop() : "";
  return (last || req.headers.get("x-real-ip")?.trim() || "local").slice(0, 64);
}

function prune(now: number) {
  for (const [k, v] of hits) if (!v.length || v[v.length - 1] < now - 120_000) hits.delete(k);
  // still too many live keys: drop the oldest-inserted ones (Map keeps insertion order)
  if (hits.size >= MAX_KEYS) {
    let drop = hits.size - Math.floor(MAX_KEYS * 0.9);
    for (const k of hits.keys()) {
      if (drop-- <= 0) break;
      hits.delete(k);
    }
  }
}

/** true = allowed. */
export function allow(req: Request, bucket: string, max: number, windowMs: number): boolean {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
  if (arr.length >= max) {
    hits.set(key, arr);
    return false;
  }
  arr.push(now);
  if (!hits.has(key) && hits.size >= MAX_KEYS) prune(now);
  hits.set(key, arr);
  return true;
}

/** Number of tracked keys (for tests). */
export function trackedKeys(): number {
  return hits.size;
}

/** Reads a small JSON body; anything bigger than maxBytes is treated as empty. */
export async function readJson(req: Request, maxBytes = 4096): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (text.length > maxBytes) return {};
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
