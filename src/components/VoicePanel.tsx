"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import type AgoraRTC from "agora-rtc-sdk-ng";
import type { IAgoraRTCClient, IMicrophoneAudioTrack } from "agora-rtc-sdk-ng";

type Status = "idle" | "connecting" | "connected" | "disconnecting";
type LogEntry = { ts: string; msg: string; type: "info" | "error" | "event" | "rag" };
type KBSource = { id: string; text: string; chunk_index: number; created_at?: string };
type KBData = { total: number; sources: Record<string, KBSource[]> } | null;

export default function VoicePanel() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [showDebug, setShowDebug] = useState(true);
  const [kbData, setKbData] = useState<KBData>(null);
  const [kbLoading, setKbLoading] = useState(false);
  const [showKB, setShowKB] = useState(false);

  const clientRef = useRef<IAgoraRTCClient | null>(null);
  const micRef = useRef<IMicrophoneAudioTrack | null>(null);
  const agentIdRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const debugPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const addLog = useCallback((msg: string, type: LogEntry["type"] = "info") => {
    setLogs((prev) => [...prev.slice(-100), { ts: new Date().toLocaleTimeString(), msg, type }]);
  }, []);

  const fmt = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  const loadKB = useCallback(async () => {
    setKbLoading(true);
    try {
      const res = await fetch("/api/knowledge");
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setKbData(data);
      setShowKB(true);
    } catch (err) {
      setKbData(null);
      addLog(`KB load error: ${err instanceof Error ? err.message : "Failed"}`, "error");
    } finally {
      setKbLoading(false);
    }
  }, [addLog]);

  // Poll server debug log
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
    setStatus("connecting");
    addLog("Starting agent...");

    try {
      const res = await fetch("/api/agent/start", { method: "POST" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed to start");
      const data = await res.json();

      addLog(`Agent started: ${data.agentId}`, "event");
      addLog(`Channel: ${data.channelName}, UID: ${data.uid}`, "info");

      const Agora = (await import("agora-rtc-sdk-ng")).default as typeof AgoraRTC;
      const client = Agora.createClient({ mode: "rtc", codec: "vp8" });
      clientRef.current = client;
      agentIdRef.current = data.agentId;

      // Log all RTC events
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
          addLog(`Playing audio from uid=${user.uid}`, "event");
        }
      });
      client.on("user-unpublished", (user, type) => {
        addLog(`RTC: user-unpublished uid=${user.uid} type=${type}`, "event");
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

      setStatus("connected");
      setDuration(0);
      timerRef.current = setInterval(() => setDuration((d) => d + 1), 1000);

      // Start polling server-side debug log
      startDebugPoll();

      addLog("Waiting for agent to join and speak...", "info");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      addLog(`ERROR: ${msg}`, "error");
      setError(msg);
      setStatus("idle");
    }
  }, [addLog, startDebugPoll]);

  const endCall = useCallback(async () => {
    setStatus("disconnecting");
    addLog("Ending call...");
    if (timerRef.current) clearInterval(timerRef.current);
    if (debugPollRef.current) clearInterval(debugPollRef.current);
    try {
      micRef.current?.close();
      await clientRef.current?.leave();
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
  }, [addLog]);

  const toggleMute = useCallback(() => {
    if (micRef.current) {
      micRef.current.setEnabled(muted);
      setMuted(!muted);
    }
  }, [muted]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    micRef.current?.close();
    clientRef.current?.leave();
  }, []);

  const active = status === "connected";
  const busy = status === "connecting" || status === "disconnecting";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Main card */}
      <div style={{
        borderRadius: 16, overflow: "hidden", border: "1px solid var(--border)",
        background: "white", boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}>
        {/* Orb area */}
        <div className="orb-backdrop" style={{
          display: "flex", flexDirection: "column", alignItems: "center",
          justifyContent: "center", padding: "48px 32px",
        }}>
          <Orb status={status} />
          <p style={{
            color: "rgba(255,255,255,0.7)", fontSize: 14, fontWeight: 500, marginTop: 16,
          }}>
            {active ? "Listening..." : busy ? (status === "connecting" ? "Connecting..." : "Ending...") : "Ready to chat"}
          </p>
          {active && (
            <div style={{
              marginTop: 12, padding: "4px 16px", borderRadius: 99,
              background: "rgba(255,255,255,0.1)", color: "rgba(255,255,255,0.8)",
              fontSize: 13, fontFamily: "monospace", fontWeight: 500,
            }}>
              {fmt(duration)}
            </div>
          )}
        </div>

        {/* Controls */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          gap: 12, padding: "16px 24px", borderTop: "1px solid var(--border)",
        }}>
          {active && (
            <button onClick={toggleMute} style={{
              width: 44, height: 44, borderRadius: "50%", border: "1px solid var(--border)",
              background: muted ? "#FEE2E2" : "white", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              {muted ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>
                  <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2c0 .67-.1 1.32-.27 1.93"/><line x1="12" y1="19" x2="12" y2="22"/>
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--fg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                  <line x1="12" y1="19" x2="12" y2="22"/>
                </svg>
              )}
            </button>
          )}

          {active ? (
            <button onClick={endCall} style={{
              width: 56, height: 56, borderRadius: "50%", border: "none",
              background: "#EF4444", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/>
                <line x1="23" y1="1" x2="1" y2="23"/>
              </svg>
            </button>
          ) : (
            <button onClick={startCall} disabled={busy} style={{
              padding: "12px 32px", borderRadius: 99, border: "none",
              background: "var(--blue)", color: "white", fontSize: 14, fontWeight: 600,
              cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1,
              display: "flex", alignItems: "center", gap: 8,
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>
              </svg>
              {busy ? "Connecting..." : "Start Voice Chat"}
            </button>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{
          padding: "12px 16px", borderRadius: 10, fontSize: 13,
          background: "#FEF2F2", color: "#991B1B", border: "1px solid #FECACA",
        }}>
          {error}
        </div>
      )}

      {/* Pipeline info */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        {[
          { n: "1", label: "Speech → Text", tech: "Agora ASR", color: "var(--blue)" },
          { n: "2", label: "Knowledge Search", tech: "Milvus RAG", color: "var(--red)" },
          { n: "3", label: "Text → Voice", tech: "ElevenLabs TTS", color: "var(--blue-dark)" },
        ].map((s) => (
          <div key={s.n} style={{
            padding: 16, borderRadius: 12, background: "white",
            border: "1px solid var(--border)",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <div style={{
                width: 22, height: 22, borderRadius: 6, fontSize: 11, fontWeight: 700,
                background: s.color, color: "white",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>{s.n}</div>
              <span style={{ fontSize: 11, color: "var(--muted)" }}>{s.label}</span>
            </div>
            <p style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)" }}>{s.tech}</p>
          </div>
        ))}
      </div>

      {/* Debug Panel */}
      <div style={{
        borderRadius: 12, border: "1px solid var(--border)", background: "#0F172A",
        overflow: "hidden",
      }}>
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "10px 16px", borderBottom: "1px solid #1E293B",
        }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "#94A3B8", letterSpacing: 0.5 }}>
            DEBUG LOG
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setLogs([])} style={{
              fontSize: 11, color: "#64748B", background: "none", border: "none", cursor: "pointer",
            }}>Clear</button>
            <button onClick={() => setShowDebug(!showDebug)} style={{
              fontSize: 11, color: "#64748B", background: "none", border: "none", cursor: "pointer",
            }}>{showDebug ? "Hide" : "Show"}</button>
          </div>
        </div>
        {showDebug && (
          <div style={{
            maxHeight: 400, overflowY: "auto", padding: "8px 16px",
            fontFamily: "monospace", fontSize: 11, lineHeight: 1.7,
          }}>
            {logs.length === 0 ? (
              <p style={{ color: "#475569" }}>Start a voice chat to see debug output...</p>
            ) : (
              logs.map((log, i) => (
                <div key={i} style={{
                  color: log.type === "error" ? "#F87171" :
                         log.type === "event" ? "#38BDF8" :
                         log.type === "rag" ? "#A78BFA" : "#94A3B8",
                  wordBreak: "break-word",
                }}>
                  <span style={{ color: "#475569" }}>{log.ts}</span>{" "}
                  {log.msg}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Knowledge Base Viewer */}
      <div style={{
        borderRadius: 12, border: "1px solid var(--border)", background: "white",
        overflow: "hidden",
      }}>
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "12px 16px", borderBottom: "1px solid var(--border)",
        }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)" }}>
            Knowledge Base Contents
          </span>
          <button onClick={loadKB} disabled={kbLoading} style={{
            fontSize: 12, fontWeight: 500, color: "var(--blue)", background: "var(--blue-light)",
            border: "none", borderRadius: 6, padding: "4px 12px", cursor: kbLoading ? "not-allowed" : "pointer",
            opacity: kbLoading ? 0.6 : 1,
          }}>
            {kbLoading ? "Loading..." : kbData ? "Refresh" : "Load"}
          </button>
        </div>
        {showKB && kbData && (
          <div style={{ padding: 16, maxHeight: 500, overflowY: "auto" }}>
            <p style={{ fontSize: 12, color: "var(--muted)", marginBottom: 12 }}>
              {kbData.total} total chunks across {Object.keys(kbData.sources).length} source(s)
            </p>
            {Object.entries(kbData.sources).map(([source, chunks]) => (
              <div key={source} style={{ marginBottom: 16 }}>
                <div style={{
                  display: "flex", alignItems: "center", gap: 8, marginBottom: 8,
                }}>
                  <span style={{
                    fontSize: 11, fontWeight: 600, color: "var(--blue-dark)",
                    background: "var(--blue-light)", borderRadius: 4, padding: "2px 8px",
                  }}>{source}</span>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>{chunks.length} chunks</span>
                </div>
                {chunks.map((chunk) => (
                  <div key={chunk.id} style={{
                    padding: "8px 12px", marginBottom: 4, borderRadius: 6,
                    background: "#F8FAFC", border: "1px solid #E2E8F0",
                    fontSize: 12, lineHeight: 1.5, color: "#334155",
                  }}>
                    <span style={{ color: "#94A3B8", fontSize: 10, marginRight: 6 }}>
                      #{chunk.chunk_index}
                    </span>
                    {chunk.text.length > 200 ? chunk.text.slice(0, 200) + "..." : chunk.text}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {showKB && !kbData && !kbLoading && (
          <div style={{ padding: 16, fontSize: 12, color: "var(--muted)" }}>
            No data loaded. Click Load above.
          </div>
        )}
      </div>
    </div>
  );
}

/* Canvas-based orb visualizer */
function Orb({ status }: { status: Status }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const anim = useRef(0);

  const isActive = status === "connected";
  const isBusy = status === "connecting" || status === "disconnecting";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const size = 200;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let t = 0;
    const cx = size / 2, cy = size / 2, base = 44;

    const draw = () => {
      t += isActive ? 0.025 : isBusy ? 0.015 : 0.005;
      ctx.clearRect(0, 0, size, size);

      // Glow
      const gR = base * (isActive ? 2.2 + Math.sin(t) * 0.2 : 1.6);
      const g = ctx.createRadialGradient(cx, cy, base * 0.3, cx, cy, gR);
      g.addColorStop(0, isActive ? "rgba(9,157,253,0.25)" : isBusy ? "rgba(9,157,253,0.15)" : "rgba(100,116,139,0.1)");
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);

      // Rings
      if (isActive || isBusy) {
        const rings = isActive ? 2 : 1;
        for (let i = 0; i < rings; i++) {
          const phase = (t * 1.3 + i * 2) % (Math.PI * 2);
          ctx.beginPath();
          ctx.arc(cx, cy, base + Math.sin(phase) * 12 + i * 10, 0, Math.PI * 2);
          ctx.strokeStyle = "#099DFD";
          ctx.globalAlpha = 0.1 + Math.sin(phase) * 0.05;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      // Orb blob
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        let r = base;
        if (isActive) r += Math.sin(a * 3 + t * 3) * 4 + Math.sin(a * 5 + t * 2) * 2;
        else if (isBusy) r += Math.sin(a * 2 + t * 3) * 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();

      const og = ctx.createRadialGradient(cx - 10, cy - 10, 0, cx, cy, base * 1.1);
      og.addColorStop(0, isActive ? "#38BDF8" : isBusy ? "#60A5FA" : "#94A3B8");
      og.addColorStop(1, isActive ? "#099DFD" : isBusy ? "#099DFD" : "#64748B");
      ctx.fillStyle = og;
      ctx.fill();

      // Highlight
      ctx.beginPath();
      ctx.arc(cx - 12, cy - 12, 16, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      ctx.fill();

      anim.current = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(anim.current);
  }, [isActive, isBusy]);

  return <canvas ref={ref} style={{ width: 200, height: 200 }} />;
}
