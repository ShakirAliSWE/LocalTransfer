import { NextResponse } from "next/server";
import {
  signalingConfigured,
  touchAndListPeers,
  usingRedis,
} from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!signalingConfigured()) {
    return NextResponse.json(
      {
        error:
          "Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel env.",
      },
      { status: 503 },
    );
  }

  try {
    const body = (await request.json()) as { id?: string; name?: string };
    if (!body.id || !body.name) {
      return NextResponse.json(
        { error: "id and name required" },
        { status: 400 },
      );
    }

    const peers = await touchAndListPeers(body.id, body.name);
    return NextResponse.json({
      ok: true,
      store: usingRedis() ? "redis" : "memory",
      peers,
    });
  } catch (error) {
    console.error("[signaling/join]", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Signaling store failed",
      },
      { status: 500 },
    );
  }
}
