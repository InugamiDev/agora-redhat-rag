// intent: Start Agora Conversational AI agent via agora-agent-server-sdk
// status: done
// next: called by useAgoraVoice hook
// confidence: high

import { NextResponse } from "next/server";
import {
  AgoraClient,
  Agent,
  Area,
  DeepgramSTT,
  ExpiresIn,
  MiniMaxTTS,
  OpenAI,
} from "agora-agent-server-sdk";
import { generateRtcRtmToken, DEFAULT_AGENT_UID } from "@/lib/agora";
import { getUseCase } from "@/config/use-cases";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { useCaseSlug } = body as { useCaseSlug?: string };

    const useCase = useCaseSlug ? getUseCase(useCaseSlug) : undefined;

    const appId = requireEnv("AGORA_APP_ID");
    const appCertificate = requireEnv("AGORA_APP_CERTIFICATE");
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    // intent: RAG proxy requires a publicly accessible URL — Agora agent runs in the cloud
    // status: done
    // next: set NEXT_PUBLIC_APP_URL to a public URL (ngrok, deployed) for RAG mode
    // confidence: high
    const isPublicUrl = appUrl !== "http://localhost:3000" && !appUrl.includes("localhost") && !appUrl.includes("127.0.0.1");
    const useRagProxy = isPublicUrl && process.env.OPENAI_API_KEY;

    const channelName = `rag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const userUid = Math.floor(1000 + Math.random() * 9000);
    const agentUid = DEFAULT_AGENT_UID;

    const userToken = generateRtcRtmToken(channelName, userUid);

    // --- Build the agent via SDK (app-credentials auth, no REST API keys) ---
    const client = new AgoraClient({
      area: Area.US,
      appId,
      appCertificate,
    });

    const defaultSystemPrompt = [
      "You are a knowledgeable AI assistant powered by Milvus RAG.",
      "You answer questions using the knowledge base documents that have been uploaded.",
      "When you have relevant context from the knowledge base, reference it naturally.",
      "If you don't have relevant information in your knowledge base, say so honestly.",
      "Keep responses concise and conversational — this is a voice conversation.",
      "Avoid long lists, markdown, or formatting. Speak naturally.",
      "Maximum 2-3 sentences per response unless the user asks for detail.",
    ].join(" ");

    const systemPrompt = useCase?.systemPrompt || defaultSystemPrompt;
    const greetingMessage =
      useCase?.greetingMessage ||
      "Hi! I'm your RAG-powered assistant. I can answer questions from the knowledge base. What would you like to know?";

    const agent = new Agent({
      name: `rag-agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      instructions: systemPrompt,
      greeting: greetingMessage,
      failureMessage: "Sorry, let me try that again.",
      maxHistory: 10,
      turnDetection: {
        config: {
          speech_threshold: 0.5,
          start_of_speech: {
            mode: "vad",
            vad_config: {
              interrupt_duration_ms: 160,
              prefix_padding_ms: 300,
            },
          },
          end_of_speech: {
            mode: "vad",
            vad_config: {
              silence_duration_ms: 600,
            },
          },
        },
      },
      advancedFeatures: { enable_rtm: true, enable_tools: true },
      parameters: { data_channel: "rtm", enable_error_message: true },
    })
      .withStt(
        new DeepgramSTT({
          model: "nova-3",
          language: "en",
        })
      )
      .withLlm(
        useRagProxy
          ? // RAG mode: route LLM calls through our /api/chat proxy with collection routing
            new OpenAI({
              apiKey: "internal",
              url: `${appUrl}/api/chat?collection=${useCase?.collection || "customer_support"}`,
              model: "gpt-4o-mini",
              greetingMessage,
              failureMessage: "Sorry, let me try that again.",
              maxHistory: 15,
              params: { max_tokens: 300, temperature: 0.7, top_p: 0.95 },
            })
          : // Default mode: use Agora's built-in OpenAI reseller (no public URL needed)
            new OpenAI({
              model: "gpt-4o-mini",
              greetingMessage,
              failureMessage: "Sorry, let me try that again.",
              maxHistory: 15,
              params: { max_tokens: 1024, temperature: 0.7, top_p: 0.95 },
            })
      )
      .withTts(
        new MiniMaxTTS({
          model: "speech_2_6_turbo",
          voiceId: useCase?.voiceId || "English_captivating_female1",
        })
      );

    const session = agent.createSession(client, {
      channel: channelName,
      agentUid: String(agentUid),
      remoteUids: [String(userUid)],
      idleTimeout: 60,
      expiresIn: ExpiresIn.hours(1),
      debug: true,
    });

    const agentId = await session.start();

    console.log(
      useRagProxy
        ? `[Agent] RAG mode — LLM calls routed to ${appUrl}/api/chat`
        : `[Agent] Default mode — using Agora-managed LLM (set NEXT_PUBLIC_APP_URL to a public URL for RAG)`
    );

    return NextResponse.json({
      channelName,
      uid: userUid,
      token: userToken,
      agentId,
      appId,
    });
  } catch (error) {
    console.error("Failed to start agent:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to start agent" },
      { status: 500 }
    );
  }
}
