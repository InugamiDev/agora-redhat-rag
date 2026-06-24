// intent: landing page grid of use case cards
// status: done
// next: rendered on / page
// confidence: high

"use client";

import Link from "next/link";
import { USE_CASES } from "@/config/use-cases";
import type { UseCase } from "@/config/use-cases";

const ICONS: Record<string, React.ReactNode> = {
  headset: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v-1.5a.75.75 0 0 1 .75-.75h2.25a.75.75 0 0 1 .75.75M6 12.75v-1.5a6 6 0 0 1 12 0v1.5m-12 0a2.25 2.25 0 0 0-2.25 2.25v1.5A2.25 2.25 0 0 0 6 18.75m12-6a2.25 2.25 0 0 1 2.25 2.25v1.5A2.25 2.25 0 0 1 18 18.75" />
    </svg>
  ),
  briefcase: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 0 0 .75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 0 0-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0 1 12 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 0 1-.673-.38m0 0A2.18 2.18 0 0 1 3 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 0 1 3.413-.387m7.5 0V5.25A2.25 2.25 0 0 0 13.5 3h-3a2.25 2.25 0 0 0-2.25 2.25v.894m7.5 0a48.667 48.667 0 0 0-7.5 0" />
    </svg>
  ),
  home: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
    </svg>
  ),
  smile: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15.182 15.182a4.5 4.5 0 0 1-6.364 0M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75Zm-.375 0h.008v.015h-.008V9.75Z" />
    </svg>
  ),
  cube: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m21 7.5-9-5.25L3 7.5m18 0-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
    </svg>
  ),
  video: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
    </svg>
  ),
  waveform: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.348 14.652a3.75 3.75 0 0 1 0-5.304m5.304 0a3.75 3.75 0 0 1 0 5.304m-7.425 2.121a6.75 6.75 0 0 1 0-9.546m9.546 0a6.75 6.75 0 0 1 0 9.546M5.106 18.894c-3.808-3.807-3.808-9.98 0-13.788m13.788 0c3.808 3.807 3.808 9.98 0 13.788M12 12h.008v.008H12V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
    </svg>
  ),
};

function UseCaseCard({ useCase }: { useCase: UseCase }) {
  const modeLabels: Record<string, string> = {
    orb: "Orb",
    "avatar-2d": "2D Avatar",
    "avatar-3d": "3D Avatar",
  };

  const inner = (
    <div style={{
      borderRadius: 16, overflow: "hidden",
      border: "1px solid var(--border)",
      background: "white",
      boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      opacity: useCase.available ? 1 : 0.55,
      transition: "all 0.2s",
      cursor: useCase.available ? "pointer" : "not-allowed",
    }}
    onMouseEnter={(e) => {
      if (useCase.available) {
        e.currentTarget.style.boxShadow = "0 4px 20px rgba(9,157,253,0.12)";
        e.currentTarget.style.borderColor = "var(--blue)";
        e.currentTarget.style.transform = "translateY(-2px)";
      }
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.06)";
      e.currentTarget.style.borderColor = "var(--border)";
      e.currentTarget.style.transform = "translateY(0)";
    }}
    >
      {/* Visual preview */}
      <div className="orb-backdrop" style={{
        height: 120, display: "flex", alignItems: "center", justifyContent: "center",
        position: "relative",
      }}>
        <div style={{ color: useCase.available ? "#38BDF8" : "#64748B" }}>
          {ICONS[useCase.icon] || ICONS.headset}
        </div>
        {!useCase.available && (
          <span style={{
            position: "absolute", top: 10, right: 10,
            fontSize: 10, fontWeight: 600, color: "rgba(255,255,255,0.5)",
            background: "rgba(255,255,255,0.1)", borderRadius: 99,
            padding: "2px 8px", textTransform: "uppercase", letterSpacing: 0.5,
          }}>
            Coming Soon
          </span>
        )}
      </div>

      {/* Card body */}
      <div style={{ padding: "16px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0, color: "var(--fg)" }}>
            {useCase.title}
          </h3>
          {useCase.available && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5, transition: "all 0.2s" }} className="card-arrow">
              <path d="M5 12h14m-7-7 7 7-7 7" />
            </svg>
          )}
        </div>
        <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 12px", lineHeight: 1.5 }}>
          {useCase.description}
        </p>
        <span style={{
          fontSize: 10, fontWeight: 600, color: "var(--blue-dark)",
          background: "var(--blue-light)", borderRadius: 4, padding: "2px 8px",
          textTransform: "uppercase", letterSpacing: 0.3,
        }}>
          {modeLabels[useCase.visualMode] || useCase.visualMode}
        </span>
      </div>
    </div>
  );

  if (!useCase.available) return inner;

  return (
    <Link href={`/demo/${useCase.slug}`} style={{ textDecoration: "none", color: "inherit" }}>
      {inner}
    </Link>
  );
}

export default function UseCaseGrid() {
  return (
    <div>
      {/* Hero */}
      <div style={{ textAlign: "center", marginBottom: 40 }}>
        <div style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          padding: "4px 12px", borderRadius: 99,
          background: "var(--blue-light)", marginBottom: 16,
        }}>
          <span style={{
            width: 6, height: 6, borderRadius: "50%", background: "var(--blue)",
          }} className="soft-pulse" />
          <span style={{ fontSize: 11, fontWeight: 600, color: "var(--blue-dark)" }}>
            Live Demos Available
          </span>
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 700, margin: "0 0 10px", color: "var(--fg)", lineHeight: 1.2 }}>
          Voice AI Showcase
        </h1>
        <p style={{ fontSize: 15, color: "var(--muted)", maxWidth: 540, margin: "0 auto", lineHeight: 1.6 }}>
          Real-time voice conversations powered by Agora RTC, enriched with Milvus RAG knowledge retrieval. Pick a use case to try.
        </p>
      </div>

      {/* Grid */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
        gap: 16,
      }}>
        {USE_CASES.map((uc) => (
          <UseCaseCard key={uc.slug} useCase={uc} />
        ))}
      </div>

      {/* How it works — Rule of Odds: 3 steps */}
      <div style={{
        marginTop: 40, padding: 24, borderRadius: 16,
        background: "white", border: "1px solid var(--border)",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, margin: "0 0 20px", textAlign: "center", color: "var(--muted)" }}>
          HOW IT WORKS
        </h3>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "center", gap: 12 }}>
          {[
            { n: "1", t: "Pick a Persona", d: "Choose a use case with unique voice and personality", color: "var(--blue)" },
            { n: "2", t: "Start Talking", d: "Real-time voice via Agora with AI-powered responses", color: "var(--red)" },
            { n: "3", t: "RAG Context", d: "Answers enriched by Milvus vector search", color: "var(--blue-dark)" },
          ].map((s, i) => (
            <div key={s.n} style={{ display: "flex", alignItems: "center" }}>
              <div style={{ textAlign: "center", maxWidth: 160 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: "50%", margin: "0 auto 8px",
                  background: s.color, color: "white",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 14, fontWeight: 700,
                }}>{s.n}</div>
                <p style={{ fontSize: 13, fontWeight: 600, margin: "0 0 4px", color: "var(--fg)" }}>{s.t}</p>
                <p style={{ fontSize: 11, color: "var(--muted)", margin: 0, lineHeight: 1.4 }}>{s.d}</p>
              </div>
              {i < 2 && (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--border)" strokeWidth="2" style={{ margin: "0 8px", flexShrink: 0, marginTop: -20 }}>
                  <path d="M5 12h14m-7-7 7 7-7 7" />
                </svg>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
