// intent: List all documents in a specific RAG knowledge base collection
// status: done
// confidence: high

import { NextRequest } from "next/server";
import { MilvusClient } from "@zilliz/milvus2-sdk-node";

const COLLECTION_PREFIX = "kb_";
let _client: MilvusClient | null = null;

function getClient(): MilvusClient {
  if (_client) return _client;

  const opts: ConstructorParameters<typeof MilvusClient>[0] = {
    address: process.env.MILVUS_ADDRESS || "localhost:19530",
    ssl: process.env.MILVUS_SSL === "true",
  };
  if (process.env.MILVUS_TOKEN) {
    opts.token = process.env.MILVUS_TOKEN;
  } else if (process.env.MILVUS_USERNAME && process.env.MILVUS_PASSWORD) {
    opts.username = process.env.MILVUS_USERNAME;
    opts.password = process.env.MILVUS_PASSWORD;
  }
  opts.database = process.env.MILVUS_DB_NAME || "default";

  _client = new MilvusClient(opts);
  return _client;
}

// intent: accept ?collection= query param to target the correct collection
// status: done
// confidence: high
export async function GET(req: NextRequest) {
  try {
    const client = getClient();

    const url = new URL(req.url);
    const domain = url.searchParams.get("collection") || "customer_support";
    const collectionName = COLLECTION_PREFIX + domain;

    await client.loadCollection({ collection_name: collectionName });
    const result = await client.query({
      collection_name: collectionName,
      expr: 'id != ""',
      output_fields: ["id", "source", "text", "chunk_index"],
      limit: 200,
    });

    // Group by source
    const bySource: Record<string, { id: string; text: string; chunk_index: number; created_at?: string }[]> = {};
    for (const row of result.data || []) {
      const src = row.source || "unknown";
      if (!bySource[src]) bySource[src] = [];
      bySource[src].push({
        id: row.id,
        text: row.text || "",
        chunk_index: row.chunk_index ?? 0,
        created_at: row.created_at,
      });
    }

    return Response.json({
      total: result.data?.length || 0,
      collection: domain,
      sources: bySource,
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}
