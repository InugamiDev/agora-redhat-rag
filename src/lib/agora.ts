// intent: Agora RTC token generation + Conversational AI agent management via SDK
// status: done
// next: used by /api/agent/start, /api/agent/stop, /api/agent/token
// confidence: high

import { RtcTokenBuilder, RtcRole } from "agora-token";

export const DEFAULT_AGENT_UID = 333;

const APP_ID = process.env.AGORA_APP_ID!;
const APP_CERT = process.env.AGORA_APP_CERTIFICATE!;

export function generateRtcToken(channel: string, uid: number): string {
  if (!APP_CERT) return "";
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  return RtcTokenBuilder.buildTokenWithUid(
    APP_ID,
    APP_CERT,
    channel,
    uid,
    RtcRole.PUBLISHER,
    expiry,
    expiry
  );
}

export function generateRtcRtmToken(channel: string, uid: number): string {
  if (!APP_CERT) return "";
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  return RtcTokenBuilder.buildTokenWithRtm(
    APP_ID,
    APP_CERT,
    channel,
    String(uid),
    RtcRole.PUBLISHER,
    expiry,
    expiry
  );
}
