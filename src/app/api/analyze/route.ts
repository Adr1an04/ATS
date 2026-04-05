import { NextResponse } from "next/server";

import {
  computeJobMatchScore,
  computeParseReadinessScore,
  computeParserConsistencyScore,
  resolveKeywords,
  runAnalysis,
} from "@/lib/ats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const resume = formData.get("resume");
    const keywords = formData.get("keywords");
    const jobDescription = formData.get("jobDescription");
    const pdfboxJarPath = formData.get("pdfboxJarPath");
    const tikaJarPath = formData.get("tikaJarPath");

    if (!(resume instanceof File)) {
      return NextResponse.json({ error: "No PDF file received." }, { status: 400 });
    }

    if (resume.type && resume.type !== "application/pdf") {
      return NextResponse.json({ error: "Only PDF uploads are supported." }, { status: 400 });
    }

    const resolvedKeywords = resolveKeywords({
      manualKeywords: typeof keywords === "string" ? keywords : "",
      jobDescription: typeof jobDescription === "string" ? jobDescription : "",
    });

    const buffer = Buffer.from(await resume.arrayBuffer());
    const analysis = await runAnalysis({
      fileName: resume.name,
      fileBuffer: buffer,
      keywords: resolvedKeywords.keywords,
      jobDescription: typeof jobDescription === "string" ? jobDescription : "",
      pdfboxJarPath: typeof pdfboxJarPath === "string" ? pdfboxJarPath : undefined,
      tikaJarPath: typeof tikaJarPath === "string" ? tikaJarPath : undefined,
    });

    return NextResponse.json({
      ...analysis,
      resolvedKeywords: resolvedKeywords.keywords,
      keywordSource: resolvedKeywords.source,
      jobMatchScore: computeJobMatchScore(analysis.report),
      parseReadinessScore: computeParseReadinessScore(analysis.report),
      parserConsistencyScore: computeParserConsistencyScore(analysis.report),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected analysis failure.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
