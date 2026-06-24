// intent: OpenAI-compatible RAG proxy with multi-collection routing via ?collection= param
// status: done
// confidence: high

import { NextRequest } from "next/server";
import OpenAI from "openai";
import { generateEmbedding } from "@/lib/embeddings";
import { vectorSearch } from "@/lib/milvus";

// intent: singleton OpenAI client to avoid re-initialization overhead per request
// status: done
// confidence: high
let _openai: OpenAI | null = null;
function getOpenAI() {
  if (!_openai) _openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return _openai;
}

// In-memory debug log (last 50 entries) — accessible via GET /api/chat
const debugLog: { ts: string; type: string; data: unknown }[] = [];
function log(type: string, data: unknown) {
  const entry = { ts: new Date().toISOString(), type, data };
  debugLog.push(entry);
  if (debugLog.length > 50) debugLog.shift();
  console.log(`[RAG] ${type}:`, typeof data === "string" ? data : JSON.stringify(data).slice(0, 1000));
}

// GET — return debug log
export async function GET() {
  return Response.json({ entries: debugLog });
}

// DELETE — clear debug log (called at start of new session)
export async function DELETE() {
  debugLog.length = 0;
  return Response.json({ cleared: true });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { messages, model = "gpt-4o-mini", max_tokens = 300, temperature = 0.7, stream } = body;

    log("incoming", { model, stream, messageCount: messages?.length });

    // Extract the latest user message for RAG lookup
    const lastUserMessage = [...(messages || [])].reverse().find((m: { role: string }) => m.role === "user");
    const query = lastUserMessage?.content || "";

    log("user-query", query || "(empty)");

    // intent: route RAG lookup to the correct collection based on query param
    // status: done
    // confidence: high
    const url = new URL(req.url);
    const collection = url.searchParams.get("collection") || "customer_support";

    let augmentedMessages = [...(messages || [])];
    let ragHits = 0;

    // intent: RAG lookup with timeout — skip gracefully if Milvus is slow
    // status: done
    // confidence: high
    if (query && query.length > 5) {
      try {
        const ragTimeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("RAG timeout (5s)")), 5000)
        );
        const ragLookup = async () => {
          const queryEmbedding = await generateEmbedding(query);
          return vectorSearch(queryEmbedding, 3, collection);
        };
        const results = await Promise.race([ragLookup(), ragTimeout]);
        ragHits = results.length;

        log("rag-results", {
          count: results.length,
          scores: results.map((r) => r.score.toFixed(3)),
          snippets: results.map((r, i) => `[${i + 1}] (score=${r.score.toFixed(3)}) ${r.text.slice(0, 120)}...`),
        });

        if (results.length > 0) {
          const context = results.map((r, i) => `[${i + 1}] ${r.text}`).join("\n\n");

          const contextMessage = {
            role: "system",
            content: `Relevant knowledge base context:\n\n${context}\n\nUse this context to answer the user's question. If the context doesn't contain relevant information, answer based on your general knowledge and mention that you couldn't find specific information in the knowledge base.`,
          };

          const lastUserIndex = augmentedMessages.findLastIndex((m: { role: string }) => m.role === "user");
          if (lastUserIndex >= 0) {
            augmentedMessages.splice(lastUserIndex, 0, contextMessage);
          }
        }
      } catch (error) {
        log("rag-error", (error as Error).message);
      }
    }

    // Stream response back in OpenAI-compatible format
    if (stream) {
      log("llm-call", { mode: "stream", ragHits });

      const completion = await getOpenAI().chat.completions.create({
        model,
        messages: augmentedMessages,
        max_tokens,
        temperature,
        stream: true,
      });

      const encoder = new TextEncoder();
      let fullResponse = "";

      const readable = new ReadableStream({
        async start(controller) {
          for await (const chunk of completion) {
            const delta = chunk.choices?.[0]?.delta?.content || "";
            fullResponse += delta;
            const data = JSON.stringify(chunk);
            controller.enqueue(encoder.encode(`data: ${data}\n\n`));
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
          log("llm-response", fullResponse);
        },
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }

    // Non-streaming response
    log("llm-call", { mode: "non-stream", ragHits });

    const completion = await getOpenAI().chat.completions.create({
      model,
      messages: augmentedMessages,
      max_tokens,
      temperature,
    });

    const response = completion.choices?.[0]?.message?.content || "";
    log("llm-response", response);

    return Response.json(completion);
  } catch (error) {
    log("error", (error as Error).message);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
