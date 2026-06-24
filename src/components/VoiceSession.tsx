// intent: full voice session shell for /demo/[slug] — orb + controls + debug log
// status: done
// next: rendered on /demo/[slug] page
// confidence: high

"use client";

import { useState, useRef, useEffect, useCallback, Suspense, lazy } from "react";
import dynamic from "next/dynamic";
import { useAgoraVoice } from "@/hooks/useAgoraVoice";
import { useRemoteAudioAnalyser } from "@/hooks/useRemoteAudioAnalyser";
import type { UseCase, VisualMode } from "@/config/use-cases";
import type { IRemoteAudioTrack } from "agora-rtc-sdk-ng";

const Avatar2DVisualNew = dynamic(() => import("@/components/Avatar2D"), { ssr: false });
const Avatar3DVisual = dynamic(() => import("@/components/Avatar3D"), { ssr: false });

interface VoiceSessionProps {
  useCase: UseCase;
}

export default function VoiceSession({ useCase }: VoiceSessionProps) {
  const { status, error, duration, muted, logs, remoteAudioTrack, agentText, onAgentText, startCall, endCall, toggleMute, clearLogs, formatTime } =
    useAgoraVoice({ useCaseSlug: useCase.slug });

  // Only use the shared analyser for orb mode — avatar components create their own AudioContext
  // and having two AudioContexts on the same track kills audio playback
  const isOrbMode = useCase.visualMode === "orb";
  const { amplitude } = useRemoteAudioAnalyser(isOrbMode ? remoteAudioTrack : null);
  const [showDebug, setShowDebug] = useState(true);
  const [kbData, setKbData] = useState<{ total: number; sources: Record<string, { id: string; text: string; chunk_index: number }[]> } | null>(null);
  const [kbLoading, setKbLoading] = useState(false);
  const [showKB, setShowKB] = useState(false);

  const active = status === "connected";
  const busy = status === "connecting" || status === "disconnecting";

  const loadKB = useCallback(async () => {
    setKbLoading(true);
    try {
      const res = await fetch(`/api/knowledge?collection=${encodeURIComponent(useCase.collection)}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setKbData(data);
      setShowKB(true);
    } catch {
      setKbData(null);
    } finally {
      setKbLoading(false);
    }
  }, [useCase.collection]);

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
          justifyContent: "center", padding: "48px 32px", minHeight: 520,
        }}>
          <VisualRenderer mode={useCase.visualMode} status={status} amplitude={amplitude} remoteAudioTrack={remoteAudioTrack} onAgentText={onAgentText} />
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
              {formatTime(duration)}
            </div>
          )}
        </div>
      </div>

      {/* Controls — outside the card frame */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        gap: 12, padding: "16px 24px",
        background: "white", borderRadius: 12, border: "1px solid var(--border)",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        position: "relative", zIndex: 10,
      }}>
        {active && (
          <button onClick={toggleMute} style={{
            width: 44, height: 44, borderRadius: "50%", border: "1px solid var(--border)",
            background: muted ? "#FEE2E2" : "white", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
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
            boxShadow: "0 2px 8px rgba(239,68,68,0.3)",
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
            boxShadow: "0 2px 8px rgba(9,157,253,0.3)",
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>
            </svg>
            {busy ? "Connecting..." : "Start Voice Chat"}
          </button>
        )}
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
          { n: "3", label: "Text → Voice", tech: "MiniMax TTS", color: "var(--blue-dark)" },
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
            <p style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", margin: 0 }}>{s.tech}</p>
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
            <button onClick={clearLogs} style={{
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

/* Visual renderer — switches based on mode */
function VisualRenderer({ mode, status, amplitude, remoteAudioTrack, onAgentText }: { mode: VisualMode; status: string; amplitude: number; remoteAudioTrack: IRemoteAudioTrack | null; onAgentText?: (cb: (text: string) => void) => () => void }) {
  switch (mode) {
    case "avatar-2d":
      return (
        <div style={{ width: "100%", maxWidth: 600, height: 420 }}>
          <LoadingWrapper label="2D Avatar">
            <Avatar2DVisualNew status={status} remoteAudioTrack={remoteAudioTrack} onAgentText={onAgentText} />
          </LoadingWrapper>
        </div>
      );
    case "avatar-3d":
      return (
        <div style={{ width: "100%", maxWidth: 600, height: 420 }}>
          <LoadingWrapper label="3D Avatar">
            <Avatar3DVisual status={status} remoteAudioTrack={remoteAudioTrack} onAgentText={onAgentText} />
          </LoadingWrapper>
        </div>
      );
    case "orb":
    default:
      return <OrbVisual status={status} />;
  }
}

/* Loading wrapper for lazy-loaded visuals */
function LoadingWrapper({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <Suspense fallback={
      <div style={{ width: "100%", height: "100%", minHeight: 200, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div className="soft-pulse" style={{
          width: 48, height: 48, borderRadius: "50%",
          background: "rgba(9,157,253,0.1)", border: "2px solid rgba(9,157,253,0.2)",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(56,189,248,0.6)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
          </svg>
        </div>
        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, marginTop: 10 }}>Loading {label}...</p>
      </div>
    }>
      {children}
    </Suspense>
  );
}

/* Canvas-based orb visualizer — preserved from original VoicePanel */
function OrbVisual({ status }: { status: string }) {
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

      const gR = base * (isActive ? 2.2 + Math.sin(t) * 0.2 : 1.6);
      const g = ctx.createRadialGradient(cx, cy, base * 0.3, cx, cy, gR);
      g.addColorStop(0, isActive ? "rgba(9,157,253,0.25)" : isBusy ? "rgba(9,157,253,0.15)" : "rgba(100,116,139,0.1)");
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);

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

/* Premium 2D avatar — expressive face with particle halo, gradient skin, waveform mouth */
function Avatar2DVisual({ status, amplitude }: { status: string; amplitude: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const anim = useRef(0);
  const smoothAmp = useRef(0);
  const particlesRef = useRef<{ x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number }[]>([]);

  const isActive = status === "connected";
  const isBusy = status === "connecting" || status === "disconnecting";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const size = 280;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const cx = size / 2, cy = size / 2, faceR = 72;
    let t = 0;

    // init particles
    if (particlesRef.current.length === 0) {
      for (let i = 0; i < 40; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = faceR * 1.2 + Math.random() * faceR * 0.8;
        particlesRef.current.push({
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          vx: (Math.random() - 0.5) * 0.3,
          vy: (Math.random() - 0.5) * 0.3,
          life: Math.random() * 200,
          maxLife: 150 + Math.random() * 100,
          size: 1 + Math.random() * 2,
        });
      }
    }

    const draw = () => {
      t += 0.016;
      const time = Date.now() / 1000;
      const target = isActive ? amplitude : 0;
      smoothAmp.current += (target - smoothAmp.current) * 0.18;
      const amp = smoothAmp.current;

      ctx.clearRect(0, 0, size, size);

      // ambient glow — multiple layers for depth
      for (let i = 2; i >= 0; i--) {
        const gR = faceR * (2.0 + i * 0.4) + amp * 20;
        const alpha = isActive ? 0.08 + amp * 0.06 - i * 0.02 : isBusy ? 0.05 : 0.03;
        const g = ctx.createRadialGradient(cx, cy, faceR * 0.3, cx, cy, gR);
        g.addColorStop(0, `rgba(9,157,253,${alpha})`);
        g.addColorStop(0.5, `rgba(99,102,241,${alpha * 0.5})`);
        g.addColorStop(1, "transparent");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }

      // particles — orbit and react to amplitude
      const particles = particlesRef.current;
      for (const p of particles) {
        p.life++;
        if (p.life > p.maxLife) {
          const angle = Math.random() * Math.PI * 2;
          const dist = faceR * 1.1 + Math.random() * faceR * 0.9;
          p.x = cx + Math.cos(angle) * dist;
          p.y = cy + Math.sin(angle) * dist;
          p.life = 0;
          p.maxLife = 150 + Math.random() * 100;
        }

        // gentle orbit
        const dx = p.x - cx, dy = p.y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const orbitSpeed = 0.003 + amp * 0.008;
        p.x = cx + Math.cos(angle + orbitSpeed) * (dist + amp * 0.5);
        p.y = cy + Math.sin(angle + orbitSpeed) * (dist + amp * 0.5);

        const lifeRatio = 1 - Math.abs(p.life / p.maxLife - 0.5) * 2;
        const pAlpha = isActive ? lifeRatio * (0.4 + amp * 0.4) : lifeRatio * 0.15;
        const pSize = p.size * (1 + amp * 0.5);

        ctx.beginPath();
        ctx.arc(p.x, p.y, pSize, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(56,189,248,${pAlpha})`;
        ctx.fill();
      }

      // pulsing ring
      if (isActive || isBusy) {
        const ringR = faceR + 8 + Math.sin(t * 2) * 3 + amp * 10;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(9,157,253,${0.15 + amp * 0.15})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (isActive) {
          const ringR2 = faceR + 18 + Math.sin(t * 1.5 + 1) * 4 + amp * 14;
          ctx.beginPath();
          ctx.arc(cx, cy, ringR2, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(99,102,241,${0.08 + amp * 0.08})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // face — gradient with subtle breathing
      const breathe = Math.sin(t * 1.2) * 1.5;
      const fR = faceR + breathe;
      const fg = ctx.createRadialGradient(cx - fR * 0.2, cy - fR * 0.2, 0, cx, cy, fR);
      if (isActive) {
        fg.addColorStop(0, "#93C5FD");
        fg.addColorStop(0.4, "#60A5FA");
        fg.addColorStop(1, "#2563EB");
      } else if (isBusy) {
        fg.addColorStop(0, "#93C5FD");
        fg.addColorStop(1, "#3B82F6");
      } else {
        fg.addColorStop(0, "#CBD5E1");
        fg.addColorStop(1, "#94A3B8");
      }
      ctx.beginPath();
      ctx.arc(cx, cy, fR, 0, Math.PI * 2);
      ctx.fillStyle = fg;
      ctx.fill();

      // face shadow edge
      const edgeShadow = ctx.createRadialGradient(cx, cy, fR * 0.7, cx, cy, fR);
      edgeShadow.addColorStop(0, "transparent");
      edgeShadow.addColorStop(1, "rgba(15,23,42,0.15)");
      ctx.beginPath();
      ctx.arc(cx, cy, fR, 0, Math.PI * 2);
      ctx.fillStyle = edgeShadow;
      ctx.fill();

      // eyes — larger, more expressive with emotion
      const eyeY = cy - fR * 0.12;
      const eyeSpacing = fR * 0.32;
      const eyeW = 8;
      const eyeH = 7;
      const blinkCycle = Math.sin(time * 0.25);
      const isBlink = blinkCycle > 0.97;
      const blinkSquish = isBlink ? Math.max(0.05, 1 - (blinkCycle - 0.97) * 33) : 1;

      // eyebrows — subtle
      if (!isBlink && isActive) {
        ctx.strokeStyle = "rgba(30,58,138,0.25)";
        ctx.lineWidth = 1.5;
        ctx.lineCap = "round";
        for (const side of [-1, 1]) {
          const bx = cx + side * eyeSpacing;
          const by = eyeY - eyeH - 5 - amp * 2;
          ctx.beginPath();
          ctx.moveTo(bx - 7, by + 1 * side);
          ctx.quadraticCurveTo(bx, by - 2, bx + 7, by + 1 * -side);
          ctx.stroke();
        }
      }

      for (const side of [-1, 1]) {
        const ex = cx + side * eyeSpacing;

        // eye white with glow
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeW, eyeH * blinkSquish, 0, 0, Math.PI * 2);
        ctx.fill();

        if (!isBlink) {
          // iris — colored gradient
          const irisR = 4.5;
          const lookX = amp > 0.1 ? Math.sin(time * 0.5) * 1.5 : 0;
          const irisG = ctx.createRadialGradient(ex + lookX - 0.5, eyeY - 0.5, 0, ex + lookX, eyeY, irisR);
          irisG.addColorStop(0, isActive ? "#1D4ED8" : "#475569");
          irisG.addColorStop(0.7, isActive ? "#1E3A8A" : "#334155");
          irisG.addColorStop(1, "#0F172A");
          ctx.beginPath();
          ctx.arc(ex + lookX, eyeY, irisR, 0, Math.PI * 2);
          ctx.fillStyle = irisG;
          ctx.fill();

          // pupil
          const pupilR = 2 + (isActive ? amp * 0.8 : 0);
          ctx.beginPath();
          ctx.arc(ex + lookX, eyeY, pupilR, 0, Math.PI * 2);
          ctx.fillStyle = "#020617";
          ctx.fill();

          // double catchlight
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.arc(ex + lookX - 2, eyeY - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ex + lookX + 1.5, eyeY + 1, 0.8, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.5)";
          ctx.fill();
        }
      }

      // mouth — waveform-style when speaking, smile when idle
      const mouthY = cy + fR * 0.3;
      const mouthW = fR * 0.32;

      if (isActive && amp > 0.03) {
        // waveform mouth — looks like audio visualization
        const segments = 16;
        const mouthH = 3 + amp * fR * 0.28;

        // mouth background
        ctx.fillStyle = "rgba(15,23,42,0.8)";
        ctx.beginPath();
        ctx.ellipse(cx, mouthY, mouthW + 2, mouthH + 2, 0, 0, Math.PI * 2);
        ctx.fill();

        // inner gradient
        const mouthGrad = ctx.createRadialGradient(cx, mouthY, 0, cx, mouthY, mouthW);
        mouthGrad.addColorStop(0, "#1E293B");
        mouthGrad.addColorStop(1, "#0F172A");
        ctx.beginPath();
        ctx.ellipse(cx, mouthY, mouthW, mouthH, 0, 0, Math.PI * 2);
        ctx.fillStyle = mouthGrad;
        ctx.fill();

        // waveform bars inside mouth
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, mouthY, mouthW - 2, Math.max(mouthH - 2, 1), 0, 0, Math.PI * 2);
        ctx.clip();

        const barW = (mouthW * 2) / segments;
        for (let i = 0; i < segments; i++) {
          const bx = cx - mouthW + i * barW + barW * 0.5;
          const wave = Math.sin(i * 0.8 + time * 8) * 0.5 + 0.5;
          const barH = (2 + wave * amp * mouthH * 1.5);
          const alpha = 0.3 + wave * 0.5;
          ctx.fillStyle = `rgba(56,189,248,${alpha})`;
          ctx.fillRect(bx - barW * 0.3, mouthY - barH / 2, barW * 0.6, barH);
        }
        ctx.restore();

        // tongue hint for wide open
        if (mouthH > 12) {
          ctx.fillStyle = "rgba(239,68,68,0.2)";
          ctx.beginPath();
          ctx.ellipse(cx, mouthY + mouthH * 0.25, mouthW * 0.4, mouthH * 0.25, 0, 0, Math.PI);
          ctx.fill();
        }
      } else {
        // resting smile — bezier curve
        const smileAmt = isActive ? 0.12 : isBusy ? 0.05 : 0.08;
        ctx.strokeStyle = isActive ? "rgba(30,58,138,0.5)" : "rgba(51,65,85,0.4)";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx - mouthW * 0.7, mouthY);
        ctx.quadraticCurveTo(cx, mouthY + fR * smileAmt, cx + mouthW * 0.7, mouthY);
        ctx.stroke();
      }

      // cheek blush when speaking
      if (isActive && amp > 0.05) {
        const blushAlpha = amp * 0.12;
        for (const side of [-1, 1]) {
          const bx = cx + side * (fR * 0.48);
          const by = cy + fR * 0.15;
          const blush = ctx.createRadialGradient(bx, by, 0, bx, by, 12);
          blush.addColorStop(0, `rgba(248,113,113,${blushAlpha})`);
          blush.addColorStop(1, "transparent");
          ctx.fillStyle = blush;
          ctx.beginPath();
          ctx.arc(bx, by, 12, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // specular highlights on face
      const spec = ctx.createRadialGradient(cx - fR * 0.28, cy - fR * 0.28, 0, cx - fR * 0.28, cy - fR * 0.28, fR * 0.35);
      spec.addColorStop(0, "rgba(255,255,255,0.12)");
      spec.addColorStop(1, "transparent");
      ctx.beginPath();
      ctx.arc(cx, cy, fR, 0, Math.PI * 2);
      ctx.fillStyle = spec;
      ctx.fill();

      anim.current = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(anim.current);
  }, [isActive, isBusy, amplitude]);

  return <canvas ref={ref} style={{ width: 340, height: 340 }} />;
}

/* Placeholder for future visual modes */
function PlaceholderVisual({ label, status }: { label: string; status: string }) {
  const isActive = status === "connected";
  return (
    <div style={{
      width: 200, height: 200, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center",
    }}>
      <div style={{
        width: 88, height: 88, borderRadius: "50%",
        background: isActive ? "rgba(9,157,253,0.15)" : "rgba(100,116,139,0.1)",
        border: `2px solid ${isActive ? "rgba(9,157,253,0.3)" : "rgba(100,116,139,0.15)"}`,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={isActive ? "#38BDF8" : "#94A3B8"} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
        </svg>
      </div>
      <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 12 }}>{label} — Coming Soon</p>
    </div>
  );
}
