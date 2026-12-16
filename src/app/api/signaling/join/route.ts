import { NextResponse } from "next/server";
import {
  signalingConfigured,
  upsertPeer,
  usingRedis,
} from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!signalingConfigured()) {
    return NextResponse.json(
      {
        error:
          "Signaling store not configured. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel env.",
      },
      { status: 503 },
    );
  }

  const body = (await request.json()) as { id?: string; name?: string };
  if (!body.id || !body.name) {
    return NextResponse.json({ error: "id and name required" }, { status: 400 });
  }

  await upsertPeer(body.id, body.name);
  return NextResponse.json({ ok: true, store: usingRedis() ? "redis" : "memory" });
}
