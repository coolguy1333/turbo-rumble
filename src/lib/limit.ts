/** Tiny in-memory sliding-window rate limiter, keyed by client address. */
const hits = new Map<string, number[]>();

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0] : req.headers.get("x-real-ip") || "local").trim().slice(0, 64);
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
  hits.set(key, arr);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.length || v[v.length - 1] < now - 120000) hits.delete(k);
  }
  return true;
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
