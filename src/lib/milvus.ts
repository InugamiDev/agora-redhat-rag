// intent: Milvus vector DB client singleton + helpers mirroring the prior vector API surface
// status: done
// confidence: high

import { MilvusClient, DataType, MetricType, IndexType } from '@zilliz/milvus2-sdk-node';

const COLLECTION_PREFIX = 'kb_';
const VECTOR_DIM = 1536;

let _client: MilvusClient | null = null;

function getClient(): MilvusClient {
  if (_client) return _client;
  const address = process.env.MILVUS_ADDRESS || 'localhost:19530';
  const ssl = process.env.MILVUS_SSL === 'true';
  const token = process.env.MILVUS_TOKEN;
  const username = process.env.MILVUS_USERNAME;
  const password = process.env.MILVUS_PASSWORD;
  const dbName = process.env.MILVUS_DB_NAME || 'default';

  const opts: ConstructorParameters<typeof MilvusClient>[0] = { address, ssl };
  if (token) {
    opts.token = token;
  } else if (username && password) {
    opts.username = username;
    opts.password = password;
  }
  if (dbName) opts.database = dbName;

  _client = new MilvusClient(opts);
  return _client;
}

export async function ensureCollections(domains: string[]): Promise<void> {
  const client = getClient();
  for (const domain of domains) {
    const name = COLLECTION_PREFIX + domain;
    const exists = await client.hasCollection({ collection_name: name });
    if (exists.value) continue;

    await client.createCollection({
      collection_name: name,
      fields: [
        { name: 'id', data_type: DataType.VarChar, max_length: 64, is_primary_key: true, autoID: false },
        { name: 'text', data_type: DataType.VarChar, max_length: 4000 },
        { name: 'source', data_type: DataType.VarChar, max_length: 128 },
        { name: 'chunk_index', data_type: DataType.Int64 },
        { name: 'embedding', data_type: DataType.FloatVector, dim: VECTOR_DIM },
      ],
    });

    await client.createIndex({
      collection_name: name,
      field_name: 'embedding',
      index_type: IndexType.HNSW,
      metric_type: MetricType.COSINE,
      params: { M: 16, efConstruction: 200 },
    });

    await client.loadCollection({ collection_name: name });
  }
}

export async function upsertDocument(
  id: string,
  doc: { text: string; source: string; chunk_index: number; embedding: number[] },
  domain: string
): Promise<void> {
  const client = getClient();
  const collection_name = COLLECTION_PREFIX + domain;
  await client.upsert({
    collection_name,
    data: [{ id, text: doc.text, source: doc.source, chunk_index: doc.chunk_index, embedding: doc.embedding }],
  });
}

export async function vectorSearch(
  queryEmbedding: number[],
  limit: number,
  domain: string
): Promise<{ text: string; score: number; metadata: { source: string; chunk_index: number } }[]> {
  const client = getClient();
  const collection_name = COLLECTION_PREFIX + domain;
  const res = await client.search({
    collection_name,
    data: [queryEmbedding],
    limit,
    output_fields: ['text', 'source', 'chunk_index'],
    params: { ef: 64 },
  });
  return (res.results || []).map((r: any) => ({
    text: r.text as string,
    score: r.score as number,
    metadata: { source: r.source as string, chunk_index: r.chunk_index as number },
  }));
}
