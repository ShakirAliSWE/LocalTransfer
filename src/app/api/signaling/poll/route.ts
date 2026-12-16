import { NextResponse } from "next/server";
import { pollMailbox, signalingConfigured } from "@/lib/signaling-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!signalingConfigured()) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const name = searchParams.get("name") || "Device";
    if (!id) {
      return NextResponse.json({ error: "id required" }, { status: 400 });
    }

    const mailbox = await pollMailbox(id, name);
    return NextResponse.json(mailbox);
  } catch (error) {
    console.error("[signaling/poll]", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Signaling poll failed",
      },
      { status: 500 },
    );
  }
}
