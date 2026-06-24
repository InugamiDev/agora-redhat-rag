// intent: Ingest text documents into a specific Milvus collection with vector embeddings
// status: done
// confidence: high

import { NextRequest, NextResponse } from "next/server";
import { chunkText, generateEmbeddings } from "@/lib/embeddings";
import { upsertDocument } from "@/lib/milvus";
import crypto from "crypto";

export async function POST(req: NextRequest) {
  try {
    const { text, source = "manual" } = await req.json();

    // intent: route ingestion to the correct collection via ?collection= query param
    // status: done
    // confidence: high
    const url = new URL(req.url);
    const collection = url.searchParams.get("collection") || "customer_support";

    if (!text || typeof text !== "string") {
      return NextResponse.json({ error: "text field is required" }, { status: 400 });
    }

    // Chunk the text
    const chunks = chunkText(text, 500, 50);

    if (chunks.length === 0) {
      return NextResponse.json({ error: "Text too short to process" }, { status: 400 });
    }

    // Generate embeddings for all chunks in batch
    const embeddings = await generateEmbeddings(chunks);

    // Upsert each chunk with its embedding into Milvus
    const docIds: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const docId = `doc_${crypto.randomUUID().slice(0, 8)}_chunk_${i}`;
      await upsertDocument(
        docId,
        {
          text: chunks[i],
          embedding: embeddings[i],
          source,
          chunk_index: i,
        },
        collection
      );
      docIds.push(docId);
    }

    return NextResponse.json({
      success: true,
      chunks_created: chunks.length,
      doc_ids: docIds,
      source,
      collection,
    });
  } catch (error) {
    console.error("Ingest error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Ingest failed" },
      { status: 500 }
    );
  }
}
