# Contributing to agora-redhat-rag

Thanks for your interest! This repo is part of the [rag-provider-demo](https://github.com/InugamiDev?tab=repositories) series — sibling demos that swap the vector backend behind the same Agora ConvoAI front-end.

## Getting started

1. Fork and clone the repo.
2. `npm install --legacy-peer-deps`
3. Copy `.env.example` to `.env` and fill in your Agora App ID + App Certificate, your OpenAI key, and your Milvus connection details.
4. `npm run setup` to create schema / collections.
5. `npm run seed` to populate the knowledge base.
6. `npm run dev` and open `http://localhost:3000`.

For RAG mode end-to-end (with the Agora cloud agent actually reaching your `/api/chat`), `NEXT_PUBLIC_APP_URL` must be publicly accessible — use ngrok in dev.

## Pull requests

- Keep changes focused — one concern per PR.
- Run `npx tsc --noEmit` and `npx next build` locally before pushing; CI will run both.
- For changes to the database layer, please include the equivalent change in the sibling demos when applicable.

## Reporting issues

Open an issue with the bug-report template. Include backend type (cloud vs self-hosted), Node version, and any console logs.

## Code of Conduct

Be kind. Discrimination, harassment, and personal attacks will be removed.
