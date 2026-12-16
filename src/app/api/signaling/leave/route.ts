import { NextResponse } from "next/server";
import { removePeer } from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { id?: string };
    if (!body.id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }
    await removePeer(body.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[signaling/leave]", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
