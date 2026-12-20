import { snapshot } from "@/lib/rooms";
import { allow } from "@/lib/limit";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!allow(req, "room-get", 120, 60_000)) return Response.json({ error: "Slow down" }, { status: 429 });
  const { code } = await params;
  const snap = /^[A-Za-z0-9]{1,8}$/.test(code) ? snapshot(code.toUpperCase()) : null;
  if (!snap) return Response.json({ error: "Room not found" }, { status: 404 });
  return Response.json(snap);
}
