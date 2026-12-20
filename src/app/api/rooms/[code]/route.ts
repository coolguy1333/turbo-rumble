import { snapshot } from "@/lib/rooms";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const snap = await snapshot(code.toUpperCase());
  if (!snap) return Response.json({ error: "Room not found" }, { status: 404 });
  return Response.json(snap);
}
