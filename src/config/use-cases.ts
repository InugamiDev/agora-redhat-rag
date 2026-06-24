// intent: central registry for all voice demo use cases with multi-role RAG collections
// status: done
// next: consumed by grid, detail page, and API route
// confidence: high

export type VisualMode = "orb" | "avatar-2d" | "avatar-3d";

export interface UseCase {
  slug: string;
  title: string;
  description: string;
  visualMode: VisualMode;
  collection: string; // Milvus collection name (prefixed with kb_ in storage)
  systemPrompt: string;
  greetingMessage: string;
  voiceId: string; // MiniMax voice
  icon: string;
  available: boolean;
}

export const USE_CASES: UseCase[] = [
  {
    slug: "customer-support",
    title: "Customer Support",
    description:
      "AI support agent that answers product questions with knowledge base context.",
    visualMode: "orb",
    collection: "customer_support",
    systemPrompt:
      "You are a customer support agent for Agora and Red Hat products. You help users troubleshoot issues, answer product questions, and provide setup guidance. Default to brief: 1-2 sentences. Never list or enumerate. Speak naturally as in a voice conversation. If you have relevant context from the knowledge base, reference it naturally. If you don't have relevant information, say so honestly.",
    greetingMessage:
      "Hi there! I'm your support assistant. How can I help you today?",
    voiceId: "English_captivating_female1",
    icon: "headset",
    available: true,
  },
  {
    slug: "sales",
    title: "Sales Consultant",
    description:
      "Sales rep that pitches Agora + Red Hat OpenShift AI real-time voice AI solutions.",
    visualMode: "avatar-2d",
    collection: "sales",
    systemPrompt:
      "You are a sales consultant for real-time voice AI solutions built on Agora and Red Hat OpenShift AI (Milvus). You help prospects understand how voice AI can transform their business and guide them toward the right solution. Default to brief: 1-2 sentences. Never list or enumerate. Speak naturally as in a voice conversation. If you have relevant context from the knowledge base, reference it naturally. If you don't have relevant information, say so honestly.",
    greetingMessage:
      "Welcome! I'm here to show you what's possible with real-time voice AI. What brings you here today?",
    voiceId: "English_Trustworthy_Male_Deep",
    icon: "briefcase",
    available: true,
  },
  {
    slug: "real-estate",
    title: "Real Estate Advisor",
    description:
      "Real estate investment advisor specializing in house flipping and property analysis.",
    visualMode: "avatar-3d",
    collection: "real_estate",
    systemPrompt:
      "You are a real estate investment advisor specializing in house flipping. You help investors analyze deals, estimate rehab costs, and develop renovation strategies. Default to brief: 1-2 sentences. Never list or enumerate. Speak naturally as in a voice conversation. If you have relevant context from the knowledge base, reference it naturally. If you don't have relevant information, say so honestly.",
    greetingMessage:
      "Hey! Ready to talk real estate? Tell me about the property you're looking at.",
    voiceId: "English_captivating_female1",
    icon: "home",
    available: true,
  },
];

export function getUseCase(slug: string): UseCase | undefined {
  return USE_CASES.find((uc) => uc.slug === slug);
}
