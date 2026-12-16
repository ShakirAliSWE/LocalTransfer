import { NextResponse } from "next/server";
import type { OfferMessage } from "@localtransfer/core";
import { enqueueOffer, signalingConfigured } from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!signalingConfigured()) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  const offer = (await request.json()) as OfferMessage;
  if (!offer?.target || !offer?.sessionId || !offer?.sdp || !offer?.from) {
    return NextResponse.json({ error: "invalid offer" }, { status: 400 });
  }
  await enqueueOffer(offer);
  return NextResponse.json({ ok: true });
}
