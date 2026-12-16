import { NextResponse } from "next/server";
import type { AnswerMessage } from "@localtransfer/core";
import { enqueueAnswer, signalingConfigured } from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!signalingConfigured()) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  const answer = (await request.json()) as AnswerMessage;
  if (!answer?.target || !answer?.sessionId || !answer?.sdp || !answer?.from) {
    return NextResponse.json({ error: "invalid answer" }, { status: 400 });
  }
  await enqueueAnswer(answer);
  return NextResponse.json({ ok: true });
}
