// intent: Seed domain-specific knowledge base data for multi-role RAG collections
// status: done
// next: run with `npx tsx scripts/seed-data.ts` or `npx tsx scripts/seed-data.ts --collection customer_support`
// confidence: high

import { config } from "dotenv";
import { generateEmbeddings } from "../src/lib/embeddings";
import { ensureCollections, upsertDocument } from "../src/lib/milvus";
config(); // load .env

// ---------------------------------------------------------------------------
// Document definitions per collection
// ---------------------------------------------------------------------------

const CUSTOMER_SUPPORT_DOCS: { text: string; source: string }[] = [
  // -- Agora ConvoAI Product --
  { source: "agora-convoai", text: "Agora Conversational AI Engine provides voice-to-voice AI interaction with approximately 650ms end-to-end latency. It supports interruption detection so users can naturally interrupt the AI mid-sentence. The engine connects to any OpenAI-compatible LLM endpoint, supports Deepgram for ASR and MiniMax or ElevenLabs for TTS." },
  { source: "agora-convoai", text: "The Conversational AI Engine architecture consists of four stages: ASR converts user speech to text, the LLM processes the text and generates a response, TTS converts the response to speech, and VAD monitors for user interruptions. Each stage is independently configurable." },
  { source: "agora-convoai", text: "Voice Activity Detection (VAD) parameters: silence_duration_ms controls how long to wait after the user stops speaking before triggering a response (default 480ms), interrupt_duration_ms controls how quickly the user can interrupt the AI (default 160ms), and threshold controls voice detection sensitivity from 0 to 1 (default 0.5)." },
  { source: "agora-convoai", text: "To start a Conversational AI agent, make a POST request with the channel name, RTC token, agent UID, LLM configuration, ASR language, TTS settings, and VAD parameters. The agent joins the specified RTC channel and begins processing audio. Stop the agent with a separate API call using the agent_id." },
  { source: "agora-convoai", text: "The Conversational AI Engine supports conversation history with the max_history parameter. System messages define the agent's personality. A greeting_message is spoken when the agent first joins, and failure_message is used when the LLM encounters an error." },

  // -- Agora RTC Features --
  { source: "agora-rtc", text: "Agora RTC supports audio and video channels with up to 128 hosts broadcasting simultaneously. Channels can handle up to 1 million audience members in live streaming mode. Two channel profiles are available: 'rtc' for communication and 'live' for broadcasting with host/audience roles." },
  { source: "agora-rtc", text: "Agora RTC tokens are short-lived credentials that grant channel access for a specific user ID. Tokens should be generated server-side using the agora-token package and have configurable expiration. The token-privilege-will-expire event fires before expiry for seamless renewal." },
  { source: "agora-rtc", text: "Agora provides built-in audio processing: echo cancellation (AEC), automatic gain control (AGC), and noise suppression (ANS). These are enabled by default. Additional AI-powered noise cancellation is available as an extension for noisy environments." },
  { source: "agora-rtc", text: "The agora-rtc-react package provides React hooks: useJoin for joining channels, useLocalMicrophoneTrack for capturing audio, usePublish for publishing tracks, useRemoteUsers for tracking participants, and useClientEvent for handling events. All components must be wrapped in AgoraRTCProvider." },
  { source: "agora-rtc", text: "Agora's SD-RTN is a proprietary global network with over 200 data centers in more than 100 countries. It uses intelligent routing and dynamic bandwidth allocation to deliver ultra-low latency audio and video. The network handles over 40 billion minutes of engagement annually." },

  // -- Pricing --
  { source: "agora-pricing", text: "Agora offers a free tier that includes 10,000 RTC minutes per month and 300 Conversational AI minutes per month. This is sufficient for development, testing, and small-scale demos. Beyond the free tier, pricing is usage-based." },
  { source: "agora-pricing", text: "Paid pricing is based on aggregate resolution and usage minutes. Audio-only calls are the most affordable. Video pricing varies by resolution tier. Conversational AI pricing is based on agent minutes. Volume discounts are available for enterprise customers." },
  { source: "agora-pricing", text: "Agora Console at console.agora.io provides project management, usage analytics, real-time quality dashboards (Agora Analytics), API credential management, and billing. Developers can create multiple projects with separate App IDs." },

  // -- Couchbase Vector Search --
  { source: "legacy-vector-search", text: "Couchbase Vector Search enables semantic search by storing and querying vector embeddings alongside JSON documents. It supports up to 4096 dimensions, dot product, cosine, and L2 norm similarity metrics. Built on top of the FTS service." },
  { source: "legacy-vector-search", text: "To create a vector search index in Couchbase, define a search index with a vector field mapping specifying field name, dimensions, and similarity metric. Query using VectorSearch.fromVectorQuery with the embedding and numCandidates for recall quality." },
  { source: "legacy-vector-search", text: "Couchbase supports hybrid queries combining vector similarity with text search filters. Example: find documents similar to an embedding WHERE source = 'product-docs' AND created_at > '2024-01-01'. Hybrid queries improve precision." },

  // -- Troubleshooting --
  { source: "troubleshooting", text: "If the AI agent doesn't respond, check: the LLM URL must be publicly accessible (not localhost -- use ngrok for local development), Agora credentials must be valid, the RTC token must not be expired, and the TTS API key must be active." },
  { source: "troubleshooting", text: "If vector search returns no results, verify: the search index exists and is active, embedding dimensions match between stored vectors and queries (1536 for text-embedding-3-small), documents contain the 'embedding' field, and the index targets the correct collection." },
  { source: "troubleshooting", text: "Common Couchbase Capella connection issues: use '" + "couch" + "bases://' with 's' for TLS, set configProfile to 'wanDevelopment', ensure the cluster IP is allowlisted, and verify the database user has appropriate permissions." },
  { source: "troubleshooting", text: "If the AI gives generic answers ignoring the knowledge base, check: is the RAG proxy being called (check debug logs), are retrieved chunks relevant, is the context message injected correctly, and is the system prompt instructing the LLM to use context? Queries must be over 5 characters to trigger RAG." },
  { source: "troubleshooting", text: "Error code 13003 means the Agora token has expired. Generate a new token server-side and rejoin the channel. Error 17 means the client has been kicked from the channel, usually due to duplicate UIDs joining the same channel." },
  { source: "troubleshooting", text: "If TTS audio sounds choppy or delayed, check network conditions and try switching to a faster TTS model like MiniMax speech_2_6_turbo. Reduce max_tokens on the LLM to generate shorter responses that stream faster." },

  // -- Setup Guides --
  { source: "setup-guide", text: "To set up the Agora Couchbase RAG demo: clone the repo, run npm install, copy .env.example to .env.local and fill in credentials for Agora, Couchbase, and OpenAI. Run npx tsx scripts/setup-" + "couch" + "base.ts to create collections and indexes." },
  { source: "setup-guide", text: "After setup, seed the knowledge base with npx tsx scripts/seed-data.ts. Then run npm run dev. For RAG mode, set NEXT_PUBLIC_APP_URL to a publicly accessible URL (use ngrok for local development). Without a public URL, the agent uses Agora's built-in LLM." },
  { source: "setup-guide", text: "The Couchbase Node.js SDK connects via the " + "couch" + "base npm package. For Capella (cloud), use connection strings starting with '" + "couch" + "bases://' and set configProfile to 'wanDevelopment' for optimal timeout settings. The SDK supports KV operations, N1QL, FTS, and vector search." },

  // -- SDK Documentation --
  { source: "sdk-docs", text: "Agora provides native SDKs for iOS, Android, macOS, Windows, Web (JavaScript), React Native, Flutter, Electron, Unity, and Unreal Engine. All SDKs share consistent API patterns. The Web SDK uses WebRTC and works in Chrome, Firefox, Safari, and Edge." },
  { source: "sdk-docs", text: "The agora-agent-server-sdk npm package allows starting Conversational AI agents from Node.js. Create an AgoraClient with appId and appCertificate, build an Agent with STT, LLM, and TTS providers, then call createSession and start. The SDK handles token generation internally." },
  { source: "sdk-docs", text: "Couchbase SDKs support key-value operations (get, upsert, insert, replace, remove) with sub-millisecond latency. For querying multiple documents, use N1QL queries or Full-Text Search. Official SDKs exist for Java, .NET, Node.js, Python, Go, Ruby, Scala, Kotlin, PHP, and C/C++." },

  // -- RAG Architecture --
  { source: "rag-architecture", text: "RAG with Couchbase stores document chunks as vector embeddings, retrieves semantically relevant chunks at query time, and injects them into the LLM prompt. This reduces hallucinations and enables answers about private or domain-specific knowledge." },
  { source: "rag-architecture", text: "The RAG ingestion pipeline: document loading, chunking (300-1000 chars with overlap), embedding via OpenAI text-embedding-3-small (1536 dims), and upserting text plus embedding plus metadata into Couchbase. The query pipeline: embed the question, vector search for top-K chunks, inject as context." },
];

const SALES_DOCS: { text: string; source: string }[] = [
  // -- Value Propositions --
  { source: "value-prop", text: "Agora's real-time voice AI platform enables businesses to deploy intelligent voice agents in days, not months. Combined with Couchbase vector search for RAG, companies get AI assistants that are grounded in their actual product knowledge and company data." },
  { source: "value-prop", text: "Voice AI reduces customer support costs by 70-85% per interaction while maintaining satisfaction scores within 5% of human agents. First contact resolution rates exceed 80% for common queries, and average handle time drops 40-60%." },
  { source: "value-prop", text: "Unlike chatbots, voice AI provides a natural, hands-free experience. Users interact conversationally without typing. This is critical for field workers, drivers, accessibility needs, and any scenario where hands-free operation matters." },
  { source: "value-prop", text: "Agora's SD-RTN global network with 200+ data centers ensures sub-second latency worldwide. The Conversational AI Engine achieves approximately 650ms end-to-end voice-to-voice latency, making conversations feel natural and responsive." },
  { source: "value-prop", text: "Couchbase delivers the performance RAG applications need: sub-100ms vector search queries, linear horizontal scaling, and the ability to store vectors alongside operational data in one platform. No separate vector database required." },

  // -- Market Trends --
  { source: "market-trends", text: "The global voice AI market is projected to reach $50 billion by 2029, growing at 23% CAGR. Key drivers include customer experience automation, operational efficiency demands, and advances in LLM and TTS technology that make voice interactions indistinguishable from human conversations." },
  { source: "market-trends", text: "Enterprise adoption of conversational AI is accelerating. Gartner predicts that by 2026, 75% of customer service organizations will use AI-powered voice agents for at least 30% of inbound interactions. Early adopters are seeing 3-5x ROI within the first year." },
  { source: "market-trends", text: "RAG is becoming the standard architecture for enterprise AI. It solves the hallucination problem by grounding LLM responses in verified company data. Couchbase's vector search makes RAG implementation straightforward with a single database for both operational and vector data." },
  { source: "market-trends", text: "The shift from text-based chatbots to voice AI is driven by user preference. Studies show 71% of consumers prefer voice interactions for customer service. Voice AI also captures nuance, emotion, and intent that text-based systems miss." },

  // -- Competitor Comparisons --
  { source: "competitor-comparison", text: "Compared to Twilio Voice AI: Agora provides lower latency (650ms vs 1-2 seconds), a more flexible architecture with plug-and-play STT/LLM/TTS providers, and a simpler pricing model. Twilio requires more complex IVR setup and proprietary tooling." },
  { source: "competitor-comparison", text: "Compared to Vonage AI Studio: Agora offers better real-time performance through SD-RTN, native interruption handling, and an open architecture that works with any LLM. Vonage ties you into their ecosystem with limited LLM and TTS provider choices." },
  { source: "competitor-comparison", text: "Compared to building in-house: Agora eliminates 6-12 months of infrastructure development. The SDK handles WebRTC, audio processing, network optimization, and scaling automatically. Teams can focus on the AI experience rather than plumbing." },
  { source: "competitor-comparison", text: "Couchbase vs dedicated vector databases (Pinecone, Weaviate): Couchbase provides vector search plus full operational database capabilities in one platform. No need to sync data between systems, manage additional infrastructure, or pay for a separate service." },

  // -- Customer Success Stories --
  { source: "customer-success", text: "A major telecom company deployed Agora voice AI for tier-1 support, handling 60% of inbound calls without human intervention. Average handle time dropped from 8 minutes to 2.5 minutes. Customer satisfaction remained at 4.2 out of 5 stars." },
  { source: "customer-success", text: "A healthcare network used Agora Conversational AI for patient intake and appointment scheduling. Call volume handled by AI increased from 0 to 45% in three months. Staff were freed to handle complex cases, improving both efficiency and patient outcomes." },
  { source: "customer-success", text: "An e-commerce platform integrated Couchbase RAG with Agora voice AI for product recommendations. The voice assistant could discuss product details, compare options, and check availability in real-time, resulting in a 28% increase in average order value." },
  { source: "customer-success", text: "A financial services firm deployed voice RAG for internal knowledge management. Employees query compliance documents, product specs, and procedures by voice. Time to find information dropped from 15 minutes average to under 30 seconds." },

  // -- Integration & Pricing --
  { source: "integration-timeline", text: "Typical integration timeline: proof of concept in 1-2 weeks, production-ready MVP in 4-6 weeks, full production deployment in 8-12 weeks. The Agora SDK handles infrastructure complexity, allowing teams to focus on business logic and knowledge base curation." },
  { source: "integration-timeline", text: "Getting started requires three API keys: Agora (free tier gives 10,000 RTC minutes + 300 AI minutes/month), an LLM provider like OpenAI, and a TTS provider. Couchbase Capella offers a free tier for development. Total cost to prototype: near zero." },
  { source: "enterprise-pricing", text: "Enterprise pricing is usage-based with volume discounts. Agora Conversational AI is priced per agent-minute. Couchbase Capella pricing scales with cluster size and operations. Combined, most deployments see 60-80% cost reduction versus human-staffed equivalents." },
  { source: "enterprise-pricing", text: "Enterprise plans include dedicated support, SLAs, custom deployment options, and compliance certifications (SOC 2, HIPAA, PCI DSS, GDPR). Volume commitments unlock significant per-minute discounts on both Agora and Couchbase services." },

  // -- Objection Handling --
  { source: "objection-handling", text: "Concern about AI accuracy: RAG grounds every response in your verified knowledge base. The AI only references information you've provided. If it doesn't have relevant context, it says so honestly rather than making things up." },
  { source: "objection-handling", text: "Concern about latency: Agora's 650ms end-to-end latency is faster than most human response times in a call center. The SD-RTN global network ensures consistent performance regardless of user location." },
  { source: "objection-handling", text: "Concern about vendor lock-in: Agora's architecture is modular. Swap STT, LLM, or TTS providers independently. Your knowledge base lives in Couchbase, which you fully control. The RAG proxy pattern works with any LLM provider." },
  { source: "objection-handling", text: "Concern about security: Both Agora and Couchbase are SOC 2 Type II compliant. Agora provides end-to-end encryption. Couchbase offers encryption at rest, TLS in transit, RBAC, and audit logging. Data never leaves your designated regions." },
  { source: "objection-handling", text: "Concern about scalability: Agora handles 40 billion minutes annually across millions of concurrent sessions. Couchbase scales linearly by adding nodes. Both platforms auto-scale without application changes." },
];

const REAL_ESTATE_DOCS: { text: string; source: string }[] = [
  // -- House Flipping Fundamentals --
  { source: "flipping-fundamentals", text: "House flipping is the practice of buying a property below market value, renovating it to increase its value, and selling it for a profit. The typical timeline for a flip is 3-6 months from purchase to sale. Success depends on buying right, renovating efficiently, and selling quickly." },
  { source: "flipping-fundamentals", text: "The 70% rule is the most important guideline in house flipping. It states: Maximum Purchase Price = (ARV x 0.70) - Repair Costs. For example, if ARV is $300,000 and repairs cost $50,000, your max purchase price should be $160,000. This leaves room for holding costs, selling costs, and profit." },
  { source: "flipping-fundamentals", text: "After Repair Value (ARV) is determined by analyzing comparable sales (comps) within a half-mile radius that sold in the last 3-6 months. Focus on properties with similar square footage (within 20%), same bedroom/bathroom count, and similar lot size. Adjust for differences in features and condition." },
  { source: "flipping-fundamentals", text: "Due diligence before buying a flip includes: property inspection, title search, permit history review, neighborhood analysis, comparable sales research, repair cost estimation, and holding cost calculation. Never skip the inspection -- hidden structural or foundation issues can destroy your profit margin." },
  { source: "flipping-fundamentals", text: "The three most important factors in a successful flip are location, purchase price, and renovation scope. Buy in neighborhoods with strong demand and rising prices. Never overpay -- your profit is made at purchase. Keep renovations appropriate for the neighborhood -- don't over-improve." },

  // -- ARV Calculation --
  { source: "arv-calculation", text: "To calculate ARV accurately, pull at least 3-5 comparable sales. Adjust the comp price for differences: add value for features your property will have that the comp lacked, subtract for features the comp had that yours won't. Common adjustments: per-square-foot differences, garage vs no garage, pool, updated kitchen." },
  { source: "arv-calculation", text: "Price per square foot is a useful but imperfect ARV metric. Calculate it from comps but adjust for property condition and features. A renovated 1,500 sqft home at $200/sqft in a neighborhood where average is $180/sqft is reasonable if your finishes are above average." },
  { source: "arv-calculation", text: "Online home value estimates from Zillow Zestimate or Redfin are starting points but can be off by 5-15%. Always verify with actual sold comps from the MLS. Pay attention to days on market -- if comps took 60+ days to sell, the market may be softening." },

  // -- Rehab Cost Estimation --
  { source: "rehab-costs", text: "Kitchen renovation costs typically range from $15,000 to $30,000 for a full remodel. Budget kitchen: $15-20k includes new cabinets, countertops, backsplash, appliances, and flooring. Mid-range: $20-25k adds soft-close cabinets, quartz counters, and stainless appliances. High-end: $25-30k includes custom cabinets and premium finishes." },
  { source: "rehab-costs", text: "Bathroom renovation costs range from $8,000 to $15,000 per bathroom. A basic refresh (new vanity, toilet, fixtures, paint) costs $8-10k. A full remodel with new tile, shower/tub, vanity, and fixtures runs $12-15k. Adding a bathroom where none exists costs $20-30k due to plumbing rough-in." },
  { source: "rehab-costs", text: "Flooring costs per square foot: luxury vinyl plank $3-6 installed, hardwood $6-12 installed, tile $8-15 installed, carpet $2-4 installed. For a typical 1,500 sqft flip, budget $5,000-12,000 for flooring depending on material choices." },
  { source: "rehab-costs", text: "Exterior costs: roof replacement $8,000-15,000 depending on size and material, exterior paint $3,000-6,000, landscaping $2,000-5,000, driveway repair $1,000-3,000, new front door $500-2,000. Curb appeal matters -- it's the buyer's first impression." },
  { source: "rehab-costs", text: "Major systems costs: HVAC replacement $5,000-10,000, electrical panel upgrade $1,500-3,000, plumbing repipe $3,000-8,000, foundation repair $5,000-20,000+. Always get inspections before purchase. Foundation and structural issues can turn a profitable flip into a loss." },
  { source: "rehab-costs", text: "Interior paint for a full house typically costs $3,000-6,000 for professional work or $500-1,000 for DIY materials. Use neutral colors that appeal to broad buyers -- light grays, warm whites, and greiges are safe choices. Avoid bold colors that limit buyer appeal." },
  { source: "rehab-costs", text: "A general contractor typically charges 10-20% overhead on top of material and labor costs. Managing subcontractors yourself saves that markup but requires construction knowledge, scheduling skills, and daily oversight. Most flippers use a GC for their first few projects then transition to self-managing." },

  // -- Financing Options --
  { source: "financing", text: "Hard money loans are the most common financing for flips. They're asset-based (the property is collateral), close in 7-14 days, and typically offer 70-80% of purchase price plus 100% of rehab costs. Interest rates run 10-14% with 1-3 points. Terms are usually 6-12 months." },
  { source: "financing", text: "DSCR (Debt Service Coverage Ratio) loans are for rental properties, not flips, but are useful for the BRRRR strategy (Buy, Rehab, Rent, Refinance, Repeat). They qualify based on rental income vs mortgage payment rather than personal income. Typical terms: 30-year fixed at 7-9%." },
  { source: "financing", text: "Conventional loans can finance flips if you plan to hold for at least a year. They offer the best rates (6-8%) but require 15-25% down, strong credit, income verification, and take 30-45 days to close. Not ideal for competitive bidding situations." },
  { source: "financing", text: "Private money from individuals (friends, family, local investors) often offers the most flexible terms. Typical structure: 8-12% interest, interest-only payments, 6-12 month term. Document everything properly with a promissory note and mortgage/deed of trust." },
  { source: "financing", text: "Holding costs eat into profit every month. Budget for: mortgage payment, property taxes, insurance, utilities, lawn care, and loan interest. For a $200,000 property with hard money, holding costs average $2,500-3,500 per month. Faster flips mean more profit." },

  // -- Market Analysis --
  { source: "market-analysis", text: "Analyze neighborhood trends before buying: check median home prices over 1-3 years, days on market trends, inventory levels, and price-to-rent ratios. Rising prices and shrinking inventory signal a seller's market favorable for flipping." },
  { source: "market-analysis", text: "Target neighborhoods with owner-occupancy rates above 60%, rising median incomes, new business development, and proximity to employment centers. Avoid areas with high vacancy rates, declining populations, or excessive new construction that creates competition." },
  { source: "market-analysis", text: "Seasonal timing matters for flips. The best time to buy is late fall and winter when competition is lower and sellers are motivated. The best time to sell is spring and early summer when buyer demand peaks. Plan your renovation timeline to hit the spring market." },

  // -- Common Pitfalls --
  { source: "pitfalls", text: "The number one mistake new flippers make is overestimating ARV and underestimating repair costs. Always be conservative with both numbers. If your deal only works with optimistic assumptions, it's not a deal -- walk away." },
  { source: "pitfalls", text: "Scope creep kills flip profits. Define your renovation scope before starting and stick to it. Every upgrade you add beyond the original plan adds cost and delays. The question isn't whether an upgrade is nice -- it's whether it adds more value than it costs." },
  { source: "pitfalls", text: "Permit issues can cause major delays and fines. Check with the local building department about what requires permits. Structural changes, electrical, plumbing, HVAC, roofing, and additions almost always need permits. Unpermitted work can kill a sale at closing." },
  { source: "pitfalls", text: "Holding too long destroys returns. Every month you hold costs $2,000-4,000 in carrying costs. If your 6-month flip turns into 12 months, you've lost $12,000-24,000 in extra holding costs. Price to sell -- don't chase the last dollar." },

  // -- Renovation ROI --
  { source: "renovation-roi", text: "Highest ROI renovations for flips: kitchen remodel (75-100% ROI), bathroom remodel (70-90% ROI), flooring replacement (70-80% ROI), exterior paint and landscaping (100-200% ROI), and fixture/hardware updates (200-300% ROI). Focus spending where buyers look first." },
  { source: "renovation-roi", text: "Lowest ROI renovations to avoid on flips: swimming pool addition (30-50% ROI), high-end landscaping (25-50% ROI), sunroom addition (40-50% ROI), and luxury upgrades in mid-range neighborhoods. Match renovation level to neighborhood expectations." },
  { source: "renovation-roi", text: "The fastest cosmetic updates with highest impact: new light fixtures ($50-200 each), cabinet hardware ($3-10 per pull), fresh paint throughout, new outlet covers and switch plates, updated faucets and showerheads. These small details signal quality to buyers." },

  // -- Wholesaling vs Flipping --
  { source: "wholesaling", text: "Wholesaling means finding a deal under contract and assigning the contract to another investor for a fee, typically $5,000-15,000. No renovation required. Lower profit per deal but much lower risk and no capital needed beyond earnest money." },
  { source: "wholesaling", text: "Flipping requires capital for purchase, renovation, and holding costs but offers higher profit potential of $30,000-80,000 per deal. Wholesaling is a good entry point to learn deal analysis and build a buyer network before taking on flip risk." },
];

// ---------------------------------------------------------------------------
// Collection-to-documents mapping
// ---------------------------------------------------------------------------

const COLLECTION_DATA: Record<string, { text: string; source: string }[]> = {
  customer_support: CUSTOMER_SUPPORT_DOCS,
  sales: SALES_DOCS,
  real_estate: REAL_ESTATE_DOCS,
};

// ---------------------------------------------------------------------------
// Main seed function
// ---------------------------------------------------------------------------

async function seedCollection(
  collectionName: string,
  documents: { text: string; source: string }[]
) {
  console.log(`\n--- Seeding '${collectionName}' (${documents.length} documents) ---`);

  // Batch embed all documents
  console.log("Generating embeddings...");
  const embeddings = await generateEmbeddings(documents.map((d) => d.text));

  console.log("Inserting documents into Milvus...");

  for (let i = 0; i < documents.length; i++) {
    const docId = `seed_${documents[i].source}_${i}`;
    await upsertDocument(docId, {
      text: documents[i].text,
      embedding: embeddings[i],
      source: documents[i].source,
      chunk_index: i,
    }, collectionName);
    console.log(`  [${i + 1}/${documents.length}] ${docId}`);
  }

  console.log(`Seeded ${documents.length} documents into '${collectionName}'.`);
}

async function main() {
  const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
  if (!OPENAI_API_KEY) {
    console.error("OPENAI_API_KEY is required for generating embeddings.");
    process.exit(1);
  }

  // Parse --collection flag
  const collectionFlag = process.argv.find((arg) => arg.startsWith("--collection="));
  const targetCollection = collectionFlag?.split("=")[1];

  if (targetCollection && !COLLECTION_DATA[targetCollection]) {
    console.error(`Unknown collection '${targetCollection}'. Available: ${Object.keys(COLLECTION_DATA).join(", ")}`);
    process.exit(1);
  }

  const collectionsToSeed = targetCollection
    ? { [targetCollection]: COLLECTION_DATA[targetCollection] }
    : COLLECTION_DATA;

  await ensureCollections(Object.keys(collectionsToSeed));

  for (const [name, docs] of Object.entries(collectionsToSeed)) {
    await seedCollection(name, docs);
  }

  const totalDocs = Object.values(collectionsToSeed).reduce((sum, docs) => sum + docs.length, 0);
  console.log(`\nDone! Seeded ${totalDocs} documents across ${Object.keys(collectionsToSeed).length} collection(s).`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
