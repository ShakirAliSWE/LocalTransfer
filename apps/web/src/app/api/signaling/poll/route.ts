import { NextResponse } from "next/server";
import {
  dequeueAnswers,
  dequeueOffers,
  listPeers,
  signalingConfigured,
  upsertPeer,
} from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!signalingConfigured()) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }

  // Refresh TTL while polling so the peer stays visible
  const name = searchParams.get("name");
  if (name) {
    await upsertPeer(id, name);
  }

  const [peers, offers, answers] = await Promise.all([
    listPeers(),
    dequeueOffers(id),
    dequeueAnswers(id),
  ]);

  return NextResponse.json({ peers, offers, answers });
}
