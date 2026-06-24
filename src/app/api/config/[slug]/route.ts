// intent: env availability check per use case
// status: done
// confidence: high

import { NextResponse } from "next/server";
import { getUseCase } from "@/config/use-cases";

const ENV_REQUIREMENTS: Record<string, string[]> = {};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const useCase = getUseCase(slug);

  if (!useCase) {
    return NextResponse.json({ error: "Unknown use case" }, { status: 404 });
  }

  const requiredEnvs = ENV_REQUIREMENTS[slug] || [];
  const missingEnvs = requiredEnvs.filter((key) => !process.env[key]);

  return NextResponse.json({
    slug,
    available: useCase.available && missingEnvs.length === 0,
    missingEnvKeys: missingEnvs.length > 0 ? missingEnvs : undefined,
  });
}
