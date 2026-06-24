// intent: Stop Agora Conversational AI agent via SDK
// status: done
// confidence: high

import { NextRequest, NextResponse } from "next/server";
import { AgoraClient, Area } from "agora-agent-server-sdk";

function isAgentAlreadyStopping(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as {
    statusCode?: number;
    body?: { detail?: string; reason?: string };
    message?: string;
  };
  if (err.statusCode === 404) return true;
  const detail =
    err.body?.detail?.toLowerCase() ?? err.message?.toLowerCase() ?? "";
  if (detail.includes("already in the process of shutting down")) return true;
  return false;
}

export async function POST(req: NextRequest) {
  try {
    const { agentId } = await req.json();

    if (!agentId) {
      return NextResponse.json({ error: "agentId is required" }, { status: 400 });
    }

    const appId = process.env.AGORA_APP_ID;
    const appCertificate = process.env.AGORA_APP_CERTIFICATE;
    if (!appId || !appCertificate) {
      throw new Error("Missing AGORA_APP_ID or AGORA_APP_CERTIFICATE");
    }

    const client = new AgoraClient({
      area: Area.US,
      appId,
      appCertificate,
    });

    try {
      await client.stopAgent(agentId);
    } catch (error) {
      if (isAgentAlreadyStopping(error)) {
        return NextResponse.json({ success: true, state: "already-stopping" });
      }
      throw error;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to stop agent:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to stop agent" },
      { status: 500 }
    );
  }
}
