![CI](https://github.com/InugamiDev/agora-redhat-rag/actions/workflows/ci.yml/badge.svg) ![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg) ![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=next.js)

# Agora ConvoAI + Red Hat OpenShift AI Milvus RAG

This demo pairs Agora Conversational AI with a Milvus vector store for retrieval-augmented voice responses. The production story is Red Hat OpenShift AI on an OpenShift cluster, with Milvus deployed from the RHOAI operator reference architecture and exposed to the app through an OpenShift Route.

## Architecture

User audio enters an Agora RTC channel, Agora Conversational AI handles ASR, LLM, TTS, and interruption behavior, and the LLM calls this Next.js app for RAG. The RAG proxy embeds the user question with OpenAI `text-embedding-3-small`, searches Milvus collections using COSINE similarity, and injects the retrieved context into the LLM request.

Milvus collections are domain-scoped:

| Domain | Collection |
| --- | --- |
| Customer Support | `kb_customer_support` |
| Sales | `kb_sales` |
| Real Estate | `kb_real_estate` |

All embeddings must be 1536 dimensions.

## Quick Path: Local Milvus

1. Install dependencies:
   ```bash
   npm install
   ```

2. Copy environment defaults and fill in your Agora and OpenAI credentials:
   ```bash
   cp .env.example .env.local
   ```

3. Start local Milvus:
   ```bash
   npm run milvus:up
   ```

4. Create Milvus collections and indexes:
   ```bash
   npm run setup
   ```

5. Seed the knowledge base:
   ```bash
   npm run seed
   ```

6. Start the Next.js app:
   ```bash
   npm run dev
   ```

For local voice-agent RAG, `NEXT_PUBLIC_APP_URL` must be publicly reachable by Agora cloud services. Use a tunnel such as ngrok when running on your laptop.

## Production Path: OpenShift AI

Deploy Milvus on OpenShift with the Red Hat OpenShift AI operator reference architecture, typically via the provided Helm chart or operator-managed deployment. Expose the Milvus gRPC endpoint with an OpenShift Route, configure TLS on that Route, then set:

```bash
MILVUS_ADDRESS=milvus-kb.apps.cluster.example.com:443
MILVUS_SSL=true
MILVUS_DB_NAME=default
```

Use `MILVUS_TOKEN` when your deployment uses token auth, or `MILVUS_USERNAME` and `MILVUS_PASSWORD` when it uses username/password auth. Keep these values server-side only.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `AGORA_APP_ID` | Server-side Agora App ID. |
| `AGORA_APP_CERTIFICATE` | Server-side token certificate. Never expose it in browser code. |
| `NEXT_PUBLIC_AGORA_APP_ID` | Browser-safe Agora App ID. |
| `OPENAI_API_KEY` | Embeddings and LLM completions. |
| `NEXT_PUBLIC_APP_URL` | Public URL Agora uses to call `/api/chat`. |
| `MILVUS_ADDRESS` | Milvus host and port, such as `localhost:19530` or an OpenShift Route host with `:443`. |
| `MILVUS_USERNAME` | Optional Milvus username. |
| `MILVUS_PASSWORD` | Optional Milvus password. |
| `MILVUS_TOKEN` | Optional Milvus token. Takes precedence over username/password. |
| `MILVUS_SSL` | `true` for OpenShift Route TLS, `false` for local compose. |
| `MILVUS_DB_NAME` | Milvus database name, usually `default`. |
| `HEYGEN_API_KEY` | Optional HeyGen avatar token support. |
| `DEEPGRAM_API_KEY` | Optional BYOK STT override. |
| `ELEVENLABS_API_KEY` | Optional BYOK TTS override. |
| `ELEVENLABS_VOICE_ID` | Optional ElevenLabs voice override. |

## Scripts

| Command | Description |
| --- | --- |
| `npm run milvus:up` | Start local standalone Milvus, etcd, and MinIO. |
| `npm run milvus:down` | Stop the local Milvus compose stack. |
| `npm run setup` | Create `kb_*` collections and HNSW COSINE indexes. |
| `npm run seed` | Generate embeddings and upsert seed documents into Milvus. |
| `npm run dev` | Start the Next.js development server. |
| `npm run build` | Build the app. |

## Troubleshooting

**gRPC connection errors**

Check `MILVUS_ADDRESS`, network policy, Route configuration, and whether `MILVUS_SSL` matches the endpoint. Local compose uses `localhost:19530` with `MILVUS_SSL=false`; OpenShift Routes usually use port `443` with `MILVUS_SSL=true`.

**Dimension mismatch**

The Milvus schema is fixed at 1536 dimensions because the app uses OpenAI `text-embedding-3-small`. If you change embedding models, update `VECTOR_DIM` in `src/lib/milvus.ts` and recreate the collections.

**Poor or empty search results**

Confirm `npm run setup` and `npm run seed` completed, the app is querying the expected `kb_<domain>` collection, and the index metric is COSINE. Seeded collections are `kb_customer_support`, `kb_sales`, and `kb_real_estate`.

**OpenShift Route TLS**

For Route-backed Milvus, include `:443` in `MILVUS_ADDRESS`, set `MILVUS_SSL=true`, and verify that the Route terminates or passes TLS in a way compatible with your Milvus deployment.
