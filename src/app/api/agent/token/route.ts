// intent: Generate RTC+RTM token for Agora voice sessions
// status: done
// confidence: high

import { NextRequest, NextResponse } from "next/server";
import { generateRtcRtmToken } from "@/lib/agora";

export async function GET(request: NextRequest) {
  const appId = process.env.AGORA_APP_ID;
  const appCert = process.env.AGORA_APP_CERTIFICATE;

  if (!appId || !appCert) {
    return NextResponse.json({ error: "Agora credentials not set" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const uidStr = searchParams.get("uid") || "0";
  const uid = parseInt(uidStr, 10) || 0;
  const channel = searchParams.get("channel");

  if (!channel) {
    return NextResponse.json({ error: "channel is required" }, { status: 400 });
  }

  const token = generateRtcRtmToken(channel, uid);

  return NextResponse.json({ token, uid: uid.toString(), channel });
}
