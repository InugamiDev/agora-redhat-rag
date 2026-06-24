"use client";

import { useState } from "react";

type Result = { success: boolean; chunks_created: number; source: string };

export default function KnowledgeBase() {
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleIngest = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim(), source: source.trim() || "manual" }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Ingest failed");
      const data: Result = await res.json();
      setResult(data);
      setText("");
      setSource("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to ingest");
    } finally {
      setLoading(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "10px 14px", borderRadius: 8, fontSize: 13,
    border: "1px solid var(--border)", background: "var(--bg)", color: "var(--fg)",
    outline: "none", fontFamily: "inherit",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Upload card */}
      <div style={{ borderRadius: 16, background: "white", border: "1px solid var(--border)", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
        <div style={{ padding: "18px 24px", borderBottom: "1px solid var(--border)" }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Add to Knowledge Base</h2>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "4px 0 0" }}>
            Text is chunked, embedded via OpenAI, and stored as vectors in Milvus
          </p>
        </div>

        <div style={{ padding: 24 }}>
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Source Label</label>
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. product-docs, faq, company-info"
              style={inputStyle}
            />
          </div>

          <div style={{ marginBottom: 18 }}>
            <label style={{ display: "block", fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Content</label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste your document text here..."
              rows={6}
              style={{ ...inputStyle, resize: "none" }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
              <span style={{ fontSize: 11, color: "var(--muted-light)" }}>{text.length} characters</span>
              <span style={{ fontSize: 11, color: "var(--muted-light)" }}>~{Math.max(0, Math.ceil((text.length - 50) / 450))} chunks</span>
            </div>
          </div>

          <button
            onClick={handleIngest}
            disabled={loading || !text.trim()}
            style={{
              padding: "10px 20px", borderRadius: 8, border: "none",
              background: "var(--blue)", color: "white", fontSize: 13, fontWeight: 600,
              cursor: loading || !text.trim() ? "not-allowed" : "pointer",
              opacity: loading || !text.trim() ? 0.5 : 1,
            }}
          >
            {loading ? "Processing..." : "Ingest into Milvus"}
          </button>
        </div>
      </div>

      {/* Success */}
      {result && (
        <div className="fade-in" style={{
          padding: "12px 16px", borderRadius: 10,
          background: "#F0FDF4", border: "1px solid #BBF7D0", fontSize: 13,
        }}>
          <strong style={{ color: "#166534" }}>Ingestion Complete</strong>
          <span style={{ marginLeft: 8, color: "#15803D" }}>
            {result.chunks_created} chunks from <code>{result.source}</code>
          </span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{
          padding: "12px 16px", borderRadius: 10, fontSize: 13,
          background: "#FEF2F2", color: "#991B1B", border: "1px solid #FECACA",
        }}>{error}</div>
      )}

      {/* How RAG works */}
      <div style={{
        borderRadius: 16, background: "white", border: "1px solid var(--border)",
        padding: 24, boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
      }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, margin: "0 0 16px" }}>How the RAG Pipeline Works</h3>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
          {[
            { n: "1", t: "Ingest", d: "Chunk text into segments" },
            { n: "2", t: "Embed", d: "OpenAI text-embedding" },
            { n: "3", t: "Store", d: "Vectors in Milvus" },
            { n: "4", t: "Query", d: "Voice → vector search" },
            { n: "5", t: "Respond", d: "LLM answers with context" },
          ].map((s, i) => (
            <div key={s.n} style={{ display: "flex", alignItems: "center" }}>
              <div style={{ textAlign: "center" }}>
                <div style={{
                  width: 32, height: 32, borderRadius: "50%", margin: "0 auto 6px",
                  background: "var(--blue-light)", color: "var(--blue-dark)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 12, fontWeight: 700,
                }}>{s.n}</div>
                <p style={{ fontSize: 12, fontWeight: 600, margin: 0 }}>{s.t}</p>
                <p style={{ fontSize: 10, color: "var(--muted)", margin: "2px 0 0", maxWidth: 90 }}>{s.d}</p>
              </div>
              {i < 4 && (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--border)" strokeWidth="2" style={{ margin: "0 4px" }}>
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
