"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { getUseCase } from "@/config/use-cases";

const VoiceSession = dynamic(() => import("@/components/VoiceSession"), { ssr: false });

export default function DemoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const router = useRouter();
  const useCase = getUseCase(slug);

  if (!useCase) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Use case not found</h1>
          <p style={{ color: "var(--muted)", marginBottom: 20 }}>The demo &quot;{slug}&quot; doesn&apos;t exist.</p>
          <button onClick={() => router.push("/")} style={{
            padding: "10px 24px", borderRadius: 8, border: "none",
            background: "var(--blue)", color: "white", fontSize: 14, fontWeight: 600, cursor: "pointer",
          }}>
            Back to Showcase
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      {/* Header */}
      <header style={{
        position: "sticky", top: 0, zIndex: 50,
        borderBottom: "1px solid var(--border)",
        background: "rgba(255,255,255,0.85)",
        backdropFilter: "blur(12px)",
      }}>
        <div style={{
          maxWidth: 960, margin: "0 auto", padding: "0 24px",
          height: 64, display: "flex", alignItems: "center", justifyContent: "space-between",
        }}>
          <button onClick={() => router.push("/")} style={{
            display: "flex", alignItems: "center", gap: 8,
            background: "none", border: "none", cursor: "pointer",
            color: "var(--muted)", fontSize: 13, fontWeight: 500,
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5m7-7-7 7 7 7" />
            </svg>
            Back to Showcase
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10,
              background: "var(--blue)", display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"
                  stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <span style={{ fontWeight: 600, fontSize: 15 }}>{useCase.title}</span>
            <span style={{
              fontSize: 10, fontWeight: 600, color: "var(--blue-dark)",
              background: "var(--blue-light)", borderRadius: 99, padding: "2px 8px",
              textTransform: "uppercase", letterSpacing: 0.3,
            }}>
              {useCase.visualMode.replace("-", " ")}
            </span>
          </div>

          <div style={{ width: 130 }} />
        </div>
      </header>

      {/* Main */}
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "32px 24px 80px" }}>
        <div className="fade-in">
          <VoiceSession useCase={useCase} />
        </div>
      </main>

      {/* Footer */}
      <footer style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        borderTop: "1px solid var(--border)", background: "white",
        padding: "10px 24px", textAlign: "center",
        fontSize: 12, color: "var(--muted)",
      }}>
        Powered by{" "}
        <span style={{ fontWeight: 600, color: "var(--blue)" }}>Agora Conversational AI</span>
        {" + "}
        <span style={{ fontWeight: 600, color: "var(--red)" }}>Milvus on OpenShift AI</span>
      </footer>
    </div>
  );
}
