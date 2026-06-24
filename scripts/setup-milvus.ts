// intent: idempotent Milvus collection + index setup for all RAG domains
// status: done
// confidence: high
import { ensureCollections } from '../src/lib/milvus';

const DOMAINS = ['customer_support', 'sales', 'real_estate'];

async function main() {
  console.log('Setting up Milvus collections...');
  await ensureCollections(DOMAINS);
  console.log('Done. Collections ready:', DOMAINS.map(d => 'kb_' + d).join(', '));
}

main().catch(e => { console.error(e); process.exit(1); });
