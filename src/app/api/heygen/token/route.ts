// intent: server-side token generation for HeyGen streaming avatar
// status: done
// next: called by HeyGenAvatar component before session init
// confidence: high

import { NextResponse } from "next/server";

export async function POST() {
  const apiKey = process.env.HEYGEN_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "HEYGEN_API_KEY not configured. Add it to your .env.local file." },
      { status: 503 }
    );
  }

  try {
    const res = await fetch("https://api.heygen.com/v1/streaming.create_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
    });

    if (!res.ok) {
      const body = await res.text();
      return NextResponse.json(
        { error: `HeyGen API error: ${res.status} ${body}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    return NextResponse.json({ token: data.data?.token || data.token });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
