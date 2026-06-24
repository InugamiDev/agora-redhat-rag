// intent: HeyGen streaming avatar — photorealistic avatar via HeyGen SDK
// status: done
// next: rendered by VoiceSession for heygen mode
// confidence: high

"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import StreamingAvatar, {
  AvatarQuality,
  StreamingEvents,
  type StartAvatarResponse,
} from "@heygen/streaming-avatar";

interface HeyGenAvatarProps {
  status: string;
}

export default function HeyGenAvatar({ status }: HeyGenAvatarProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const avatarRef = useRef<StreamingAvatar | null>(null);
  const [avatarStatus, setAvatarStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const sessionRef = useRef<StartAvatarResponse | null>(null);

  const initAvatar = useCallback(async () => {
    setAvatarStatus("loading");
    setErrorMsg("");

    try {
      // Fetch token from our API route
      const tokenRes = await fetch("/api/heygen/token", { method: "POST" });
      if (!tokenRes.ok) {
        const data = await tokenRes.json().catch(() => ({}));
        throw new Error(data.error || "Failed to get HeyGen token");
      }
      const { token } = await tokenRes.json();

      const avatar = new StreamingAvatar({ token });
      avatarRef.current = avatar;

      // Listen for stream ready
      avatar.on(StreamingEvents.STREAM_READY, () => {
        if (videoRef.current && avatar.mediaStream) {
          videoRef.current.srcObject = avatar.mediaStream;
          videoRef.current.play().catch(() => {});
        }
        setAvatarStatus("ready");
      });

      avatar.on(StreamingEvents.STREAM_DISCONNECTED, () => {
        setAvatarStatus("idle");
      });

      // Start a new session with a default avatar
      const session = await avatar.newSession({
        quality: AvatarQuality.Medium,
        avatarName: "default",
      });
      sessionRef.current = session;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "HeyGen init failed";
      setErrorMsg(msg);
      setAvatarStatus("error");
    }
  }, []);

  const stopAvatar = useCallback(async () => {
    try {
      await avatarRef.current?.stopAvatar();
    } catch {
      // ignore cleanup errors
    }
    avatarRef.current = null;
    sessionRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setAvatarStatus("idle");
  }, []);

  // Auto-init when call connects, cleanup on disconnect
  useEffect(() => {
    if (status === "connected" && avatarStatus === "idle") {
      initAvatar();
    }
    if (status === "idle" && avatarStatus !== "idle") {
      stopAvatar();
    }
  }, [status, avatarStatus, initAvatar, stopAvatar]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      avatarRef.current?.stopAvatar().catch(() => {});
    };
  }, []);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: "radial-gradient(ellipse at center, #1a1a2e 0%, #0a0a1a 100%)",
        borderRadius: 16,
        overflow: "hidden",
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Video element for the avatar stream */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          display: avatarStatus === "ready" ? "block" : "none",
        }}
      />

      {/* Status overlays */}
      {avatarStatus === "loading" && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            color: "#94A3B8",
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              border: "3px solid rgba(148,163,184,0.3)",
              borderTopColor: "#099DFD",
              borderRadius: "50%",
              animation: "spin 1s linear infinite",
            }}
          />
          <span style={{ fontSize: 14 }}>Initializing HeyGen avatar...</span>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}

      {avatarStatus === "error" && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            color: "#94A3B8",
            padding: 24,
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: "50%",
              background: "rgba(234,35,40,0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
            }}
          >
            !
          </div>
          <span style={{ fontSize: 14, maxWidth: 300 }}>
            {errorMsg || "Failed to connect to HeyGen"}
          </span>
          <button
            onClick={initAvatar}
            style={{
              marginTop: 8,
              padding: "8px 20px",
              background: "#099DFD",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            Retry
          </button>
        </div>
      )}

      {avatarStatus === "idle" && status !== "connected" && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 12,
            color: "#94A3B8",
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: "50%",
              background: "rgba(9,157,253,0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
            }}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#099DFD" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
            </svg>
          </div>
          <span style={{ fontSize: 14 }}>Start the call to activate HeyGen avatar</span>
        </div>
      )}
    </div>
  );
}
