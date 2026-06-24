// intent: extracted Agora RTC + RTM + agent lifecycle hook shared by all use cases
// status: done
// next: consumed by VoiceSession component; exposes agentText for text-driven viseme lip sync
// confidence: high

"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import type AgoraRTC from "agora-rtc-sdk-ng";
import type {
  IAgoraRTCClient,
  IMicrophoneAudioTrack,
  IRemoteAudioTrack,
} from "agora-rtc-sdk-ng";

export type VoiceStatus = "idle" | "connecting" | "connected" | "disconnecting";
type LogEntry = { ts: string; msg: string; type: "info" | "error" | "event" | "rag" };

// intent: callback type for agent text updates from RTM data channel
// status: done
// confidence: high
export type AgentTextCallback = (text: string) => void;

interface UseAgoraVoiceOptions {
  useCaseSlug: string;
}

interface UseAgoraVoiceReturn {
  status: VoiceStatus;
  error: string | null;
  duration: number;
  muted: boolean;
  logs: LogEntry[];
  remoteAudioTrack: IRemoteAudioTrack | null;
  agentText: string;
  onAgentText: (cb: AgentTextCallback) => () => void;
  startCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  clearLogs: () => void;
  formatTime: (s: number) => string;
}

export function useAgoraVoice({ useCaseSlug }: UseAgoraVoiceOptions): UseAgoraVoiceReturn {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [remoteAudioTrack, setRemoteAudioTrack] = useState<IRemoteAudioTrack | null>(null);
  const [agentText, setAgentText] = useState<string>("");

  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const micRef = useRef<IMicrophoneAudioTrack | null>(null);
  const agentIdRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const debugPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // RTM client ref — typed as any because agora-rtm is dynamically imported
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rtmClientRef = useRef<any>(null);
  const rtmChannelRef = useRef<string | null>(null);

  // Agent text subscriber callbacks
  const agentTextCallbacksRef = useRef<Set<AgentTextCallback>>(new Set());

  const addLog = useCallback((msg: string, type: LogEntry["type"] = "info") => {
    setLogs((prev) => [...prev.slice(-100), { ts: new Date().toLocaleTimeString(), msg, type }]);
  }, []);

  const clearLogs = useCallback(() => setLogs([]), []);

  // intent: subscribe/unsubscribe pattern for agent text updates
  // status: done
  // confidence: high
  const onAgentText = useCallback((cb: AgentTextCallback): (() => void) => {
    agentTextCallbacksRef.current.add(cb);
    return () => {
      agentTextCallbacksRef.current.delete(cb);
    };
  }, []);

  const notifyAgentText = useCallback((text: string) => {
    setAgentText(text);
    for (const cb of agentTextCallbacksRef.current) {
      try { cb(text); } catch { /* subscriber error isolation */ }
    }
  }, []);

  // intent: parse RTM messages from Agora ConvoAI data channel and extract agent text
  // status: done
  // confidence: high
  const handleRtmMessage = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (event: any) => {
      try {
        const raw =
          typeof event.message === "string"
            ? event.message
            : new TextDecoder().decode(event.message);

        const parsed = JSON.parse(raw);

        // Agora ConvoAI sends various message formats via RTM data channel.
        // Common patterns: { type: "transcription", text: "..." }
        //                   { type: "agent_text", text: "..." }
        //                   { text: "..." }
        //                   { turn_id, words: [{text, ...}] }
        // We extract text from any recognizable pattern.
        let text: string | null = null;

        if (parsed.text && typeof parsed.text === "string") {
          text = parsed.text;
        } else if (parsed.words && Array.isArray(parsed.words)) {
          text = parsed.words.map((w: { text?: string }) => w.text || "").join("");
        } else if (parsed.data?.text && typeof parsed.data.text === "string") {
          text = parsed.data.text;
        }

        if (text && text.trim().length > 0) {
          addLog(`[RTM] Agent text: ${text.slice(0, 80)}${text.length > 80 ? "..." : ""}`, "event");
          notifyAgentText(text.trim());
        }
      } catch {
        // Non-JSON or unrecognized message format — ignore silently
      }
    },
    [addLog, notifyAgentText],
  );

  // intent: set up RTM client, login, and subscribe to channel for agent data
  // status: done
  // confidence: high
  const setupRtm = useCallback(
    async (appId: string, channelName: string, uid: number, token: string) => {
      try {
        const agoraRtm = await import("agora-rtm");
        const RTMConstructor = agoraRtm.RTM ?? (agoraRtm as any).default?.RTM ?? (agoraRtm as any).default;
        if (!RTMConstructor || typeof RTMConstructor !== "function") {
          throw new Error("Could not resolve RTM constructor from agora-rtm");
        }
        const rtmClient = new RTMConstructor(appId, String(uid), {
          logLevel: "warn",
        });

        rtmClient.addEventListener("message", handleRtmMessage);

        await rtmClient.login({ token });
        addLog("RTM: logged in", "event");

        await rtmClient.subscribe(channelName, {
          withMessage: true,
          withPresence: false,
          withMetadata: false,
          withLock: false,
        });
        addLog(`RTM: subscribed to ${channelName}`, "event");

        rtmClientRef.current = rtmClient;
        rtmChannelRef.current = channelName;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "RTM setup failed";
        addLog(`RTM ERROR: ${msg}`, "error");
        // RTM failure is non-fatal — avatar falls back to FFT-based lip sync
      }
    },
    [addLog, handleRtmMessage],
  );

  const cleanupRtm = useCallback(async () => {
    try {
      if (rtmClientRef.current) {
        if (rtmChannelRef.current) {
          await rtmClientRef.current.unsubscribe(rtmChannelRef.current).catch(() => {});
        }
        rtmClientRef.current.removeEventListener("message", handleRtmMessage);
        await rtmClientRef.current.logout().catch(() => {});
      }
    } catch { /* cleanup best-effort */ }
    rtmClientRef.current = null;
    rtmChannelRef.current = null;
  }, [handleRtmMessage]);

  const startDebugPoll = useCallback(() => {
    let lastCount = 0;
    debugPollRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/chat");
        const data = await res.json();
        const entries = data.entries || [];
        if (entries.length > lastCount) {
          const newEntries = entries.slice(lastCount);
          for (const e of newEntries) {
            const label = e.type === "error" || e.type === "rag-error" ? "error" : "rag";
            const dataStr = typeof e.data === "string" ? e.data : JSON.stringify(e.data, null, 0);
            addLog(`[SERVER] ${e.type}: ${dataStr}`, label as LogEntry["type"]);
          }
          lastCount = entries.length;
        }
      } catch {}
    }, 2000);
  }, [addLog]);

  const startCall = useCallback(async () => {
    setError(null);
    setLogs([]);
    setAgentText("");
    setStatus("connecting");

    // Clear server-side debug log from previous session
    await fetch("/api/chat", { method: "DELETE" }).catch(() => {});

    addLog("Starting agent...");

    try {
      const res = await fetch("/api/agent/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useCaseSlug }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed to start");
      const data = await res.json();

      addLog(`Agent started: ${data.agentId}`, "event");
      addLog(`Channel: ${data.channelName}, UID: ${data.uid}`, "info");

      const Agora = (await import("agora-rtc-sdk-ng")).default as typeof AgoraRTC;
      const client = Agora.createClient({ mode: "rtc", codec: "vp8" });
      clientRef.current = client;
      agentIdRef.current = data.agentId;

      client.on("user-joined", (user) => {
        addLog(`RTC: user-joined uid=${user.uid}`, "event");
      });
      client.on("user-left", (user, reason) => {
        addLog(`RTC: user-left uid=${user.uid} reason=${reason}`, "event");
      });
      client.on("user-published", async (user, type) => {
        addLog(`RTC: user-published uid=${user.uid} type=${type}`, "event");
        await client.subscribe(user, type);
        if (type === "audio") {
          user.audioTrack?.play();
          setRemoteAudioTrack(user.audioTrack ?? null);
          addLog(`Playing audio from uid=${user.uid}`, "event");
        }
      });
      client.on("user-unpublished", (user, type) => {
        addLog(`RTC: user-unpublished uid=${user.uid} type=${type}`, "event");
        if (type === "audio") setRemoteAudioTrack(null);
      });
      client.on("connection-state-change", (cur, prev) => {
        addLog(`RTC: connection ${prev} → ${cur}`, "event");
      });
      client.on("token-privilege-will-expire", () => {
        addLog("RTC: token expiring soon", "error");
      });

      addLog("Joining channel...");
      await client.join(data.appId, data.channelName, data.token, data.uid);
      addLog("Joined channel", "event");

      const mic = await Agora.createMicrophoneAudioTrack();
      micRef.current = mic;
      await client.publish([mic]);
      addLog("Microphone published", "event");

      // Set up RTM for agent text data channel (non-blocking)
      setupRtm(data.appId, data.channelName, data.uid, data.token);

      setStatus("connected");
      setDuration(0);
      timerRef.current = setInterval(() => setDuration((d) => d + 1), 1000);
      startDebugPoll();
      addLog("Waiting for agent to join and speak...", "info");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      addLog(`ERROR: ${msg}`, "error");
      setError(msg);
      setStatus("idle");
    }
  }, [useCaseSlug, addLog, startDebugPoll, setupRtm]);

  const endCall = useCallback(async () => {
    setStatus("disconnecting");
    addLog("Ending call...");
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (debugPollRef.current) { clearInterval(debugPollRef.current); debugPollRef.current = null; }
    setRemoteAudioTrack(null);
    setAgentText("");
    try {
      micRef.current?.close();
      await clientRef.current?.leave();
      await cleanupRtm();
      if (agentIdRef.current) {
        await fetch("/api/agent/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agentId: agentIdRef.current }),
        });
        addLog("Agent stopped", "event");
      }
    } catch {}
    clientRef.current = null;
    micRef.current = null;
    agentIdRef.current = null;
    setMuted(false);
    setStatus("idle");
    setDuration(0);
  }, [addLog, cleanupRtm]);

  const toggleMute = useCallback(() => {
    if (micRef.current) {
      micRef.current.setEnabled(muted);
      setMuted(!muted);
    }
  }, [muted]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (debugPollRef.current) clearInterval(debugPollRef.current);
    micRef.current?.close();
    clientRef.current?.leave();
    cleanupRtm();
  }, [cleanupRtm]);

  const formatTime = (s: number) =>
    `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  return { status, error, duration, muted, logs, remoteAudioTrack, agentText, onAgentText, startCall, endCall, toggleMute, clearLogs, formatTime };
}
