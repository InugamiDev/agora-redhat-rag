"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

const UseCaseGrid = dynamic(() => import("@/components/UseCaseGrid"), { ssr: false });
const KnowledgeBase = dynamic(() => import("@/components/KnowledgeBase"), { ssr: false });

type Tab = "showcase" | "knowledge";

export default function Home() {
  const [tab, setTab] = useState<Tab>("showcase");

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
          {/* Logo */}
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
            <span style={{ fontWeight: 600, fontSize: 15 }}>
              Agora <span style={{ color: "var(--muted-light)", margin: "0 4px" }}>&times;</span> Red Hat
            </span>
            <span style={{
              fontSize: 11, fontWeight: 500, color: "var(--blue-dark)",
              background: "var(--blue-light)", borderRadius: 99, padding: "2px 8px",
            }}>
              AI Showcase
            </span>
          </div>

          {/* Tabs */}
          <div style={{
            display: "flex", gap: 4, padding: 4, borderRadius: 10,
            background: "var(--blue-bg)", border: "1px solid var(--border)",
          }}>
            <TabBtn active={tab === "showcase"} onClick={() => setTab("showcase")}>Use Cases</TabBtn>
            <TabBtn active={tab === "knowledge"} onClick={() => setTab("knowledge")}>Knowledge Base</TabBtn>
          </div>
        </div>
      </header>

      {/* Main */}
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "32px 24px 80px" }}>
        <div className="fade-in" key={tab}>
          {tab === "showcase" ? <UseCaseGrid /> : <KnowledgeBase />}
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

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "6px 14px", borderRadius: 8, border: "none", cursor: "pointer",
        fontSize: 13, fontWeight: 500,
        background: active ? "white" : "transparent",
        color: active ? "var(--fg)" : "var(--muted)",
        boxShadow: active ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
        transition: "all 0.15s",
      }}
    >
      {children}
    </button>
  );
}
