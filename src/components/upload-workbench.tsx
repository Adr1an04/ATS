"use client";

import Link from "next/link";
import { useState } from "react";
import type { UrlObject } from "node:url";

import { analyzeResumeLineBreakdown } from "@/lib/resume-bullets";
import type { AnalyzeResult, ToolingStatus } from "@/lib/ats";

export function UploadWorkbench({ initialTooling }: { initialTooling: ToolingStatus }) {
  const [tooling, setTooling] = useState(initialTooling);
  const [jobDescription, setJobDescription] = useState("");
  const [keywords, setKeywords] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const bestParser =
    analysis?.report.parsers.find((parser) => parser.name === analysis.report.best_parser) ??
    analysis?.report.parsers.find((parser) => parser.status === "ok") ??
    null;
  const keywordHits = bestParser?.metrics.keyword_hits ?? {};
  const matchedKeywords = Object.entries(keywordHits)
    .filter(([, matched]) => matched)
    .map(([keyword]) => keyword);
  const missingKeywords = Object.entries(keywordHits)
    .filter(([, matched]) => !matched)
    .map(([keyword]) => keyword);
  const sectionCount = bestParser?.metrics.sections_found?.length ?? 0;
  const atsNotes =
    bestParser?.warnings.filter((warning) => !warning.startsWith("Missing target keywords in extracted text:")) ??
    [];
  const bestParserText =
    bestParser && analysis ? analysis.texts[bestParser.name] ?? bestParser.text ?? "" : "";
  const bulletBreakdown = bestParserText ? analyzeResumeLineBreakdown(bestParserText) : null;
  const logsHref: UrlObject = analysis
    ? {
        pathname: "/logs",
        query: { run: analysis.runId },
      }
    : { pathname: "/logs" };

  async function handleSubmit() {
    if (!file) {
      setError("Choose a PDF first.");
      return;
    }

    setError(null);
    setAnalysis(null);
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("resume", file);
      formData.append("jobDescription", jobDescription);
      formData.append("keywords", keywords);

      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as AnalyzeResult & { error?: string };

      if (!response.ok || payload.error) {
        throw new Error(payload.error || "Analysis failed.");
      }

      setAnalysis(payload);
      setTooling(payload.tooling);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Analysis failed.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--ink)]">
          ATS score
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Use this to check how your resume PDF parses in ATS-style extractors and how closely it matches a job description. Open{" "}
          <Link
            href={logsHref}
            className="rounded-sm bg-[#eef1ea] px-1 py-0.5 text-[var(--ink)] transition hover:bg-[#dde6db]"
          >
            logs
          </Link>
          .
        </p>
      </div>

      <section className="rounded-xl border border-[var(--line)] bg-white p-5">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[var(--ink)]" htmlFor="resume">
              Resume PDF
            </label>
            <input
              id="resume"
              type="file"
              accept="application/pdf"
              className="mt-2 block w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 text-sm"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--ink)]" htmlFor="jobDescription">
              Job description
            </label>
            <textarea
              id="jobDescription"
              value={jobDescription}
              onChange={(event) => setJobDescription(event.target.value)}
              placeholder="Paste the job posting here"
              rows={8}
              className="mt-2 block w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[var(--ink)]" htmlFor="keywords">
              Extra keywords (optional)
            </label>
            <input
              id="keywords"
              value={keywords}
              onChange={(event) => setKeywords(event.target.value)}
              placeholder="python, sql, aws"
              className="mt-2 block w-full rounded-md border border-[var(--line)] bg-white px-3 py-2 text-sm"
            />
          </div>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="rounded-md bg-[#17261f] px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Running..." : "Run analysis"}
          </button>

          {file ? (
            <p className="text-sm text-[var(--muted)]">
              Selected file: <span className="text-[var(--ink)]">{file.name}</span>
            </p>
          ) : null}
        </div>
      </section>

      {error ? (
        <section className="rounded-xl border border-[#d6b4aa] bg-[#fff4f1] px-4 py-3 text-sm text-[#8a3d2f]">
          {error}
        </section>
      ) : null}

      {analysis ? (
        <section className="rounded-xl border border-[var(--line)] bg-white p-5">
          <p className="text-sm text-[var(--muted)]">Job match score</p>
          <p className="mt-2 text-5xl font-semibold tracking-[-0.05em] text-[var(--ink)]">
            {Math.round(analysis.jobMatchScore ?? 0)}/100
          </p>
          <div className="mt-4 space-y-1 text-sm text-[var(--muted)]">
            <p>ATS parse score: {Math.round(analysis.parseReadinessScore ?? 0)}/100</p>
            <p>
              Parser consistency:{" "}
              {analysis.parserConsistencyScore !== null
                ? `${analysis.parserConsistencyScore.toFixed(1)}%`
                : "n/a"}
            </p>
            <p>Best parser: {analysis.report.best_parser ?? "n/a"}</p>
            <p>Keyword source: {analysis.keywordSource.replace("_", " ")}</p>
            <p>
              Keywords used:{" "}
              {analysis.resolvedKeywords.length > 0
                ? analysis.resolvedKeywords.join(", ")
                : "none"}
            </p>
            <p>Saved run: {analysis.runDir}</p>
          </div>

          <div className="mt-6 space-y-4 border-t border-[var(--line)] pt-4 text-sm text-[var(--muted)]">
            <div>
              <p className="font-medium text-[var(--ink)]">Score breakdown</p>
              <div className="mt-2 space-y-1">
                <p>
                  Job match found {matchedKeywords.length} of {analysis.resolvedKeywords.length} extracted keywords.
                </p>
                {missingKeywords.length > 0 ? (
                  <p>Still missing: {missingKeywords.join(", ")}</p>
                ) : (
                  <p>All extracted job keywords matched.</p>
                )}
                {matchedKeywords.length > 0 ? (
                  <p>Matched keywords: {matchedKeywords.join(", ")}</p>
                ) : null}
              </div>
            </div>

            <div>
              <p className="font-medium text-[var(--ink)]">ATS parser notes</p>
              <div className="mt-2 space-y-1">
                {atsNotes.map((warning) => (
                  <p key={warning}>{warning}</p>
                ))}
                {atsNotes.length === 0 ? <p>No ATS parsing issues were flagged.</p> : null}
                <p>Common resume sections detected: {sectionCount}/5 scored headings.</p>
                <p>Parser used for explanation: {bestParser?.label ?? "n/a"}.</p>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {analysis && bulletBreakdown && bulletBreakdown.totalBullets > 0 ? (
        <section className="rounded-xl border border-[var(--line)] bg-white p-5">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.03em] text-[var(--ink)]">
              Resume line breakdown
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Rule-based review from the best extracted text. It only checks bullets in Experience and Projects and does not rewrite them.
            </p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Found {bulletBreakdown.totalBullets} bullets across {bulletBreakdown.totalEntries} entries using {bestParser?.label ?? "the best parser"}.
            </p>
          </div>

          <div className="mt-6 space-y-6">
            {bulletBreakdown.sections.map((section) => (
              <div key={section.id}>
                <p className="text-sm font-medium text-[var(--ink)]">
                  {section.label} ({section.items.length})
                </p>

                <div className="mt-3 space-y-3">
                  {section.items.map((item, itemIndex) => (
                    <article
                      key={`${section.id}-${itemIndex}-${item.title}`}
                      className="rounded-xl border border-[var(--line)] bg-[#fafaf7] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-medium text-[var(--ink)]">{item.title}</h3>
                          {item.details.length > 0 ? (
                            <p className="mt-1 text-xs text-[var(--muted)]">
                              {item.details.join(" • ")}
                            </p>
                          ) : null}
                        </div>
                        <span className="rounded-full bg-[#eef1ea] px-2 py-1 text-xs text-[var(--muted)]">
                          {item.bullets.length} bullets
                        </span>
                      </div>

                      <div className="mt-3 space-y-3">
                        {item.bullets.map((bullet, bulletIndex) => (
                          <div
                            key={`${section.id}-${itemIndex}-${bulletIndex}`}
                            className="rounded-lg border border-[var(--line)] bg-white p-3"
                          >
                            <p className="text-sm text-[var(--ink)]">{bullet.text}</p>

                            <div className="mt-3 flex flex-wrap gap-2 text-xs">
                              <span
                                className={`rounded-full px-2 py-1 ${
                                  bullet.status === "strong"
                                    ? "bg-[#e7f4e7] text-[#295229]"
                                    : bullet.status === "solid"
                                      ? "bg-[#eef1ea] text-[var(--muted)]"
                                      : "bg-[#fff0e8] text-[#8a4e34]"
                                }`}
                              >
                                {bullet.score}% • {bullet.rating}
                              </span>

                              <span className="rounded-full bg-[#eef1ea] px-2 py-1 text-[var(--muted)]">
                                {bullet.signalCount}/4 signals
                              </span>

                              {bullet.presentSignals.map((signal) => (
                                <span
                                  key={`${bullet.text}-${signal}`}
                                  className="rounded-full bg-[#eef5ed] px-2 py-1 text-[#295229]"
                                >
                                  {signal}
                                </span>
                              ))}

                              {bullet.missingSignals.map((signal) => (
                                <span
                                  key={`${bullet.text}-missing-${signal}`}
                                  className="rounded-full bg-[#f8efe8] px-2 py-1 text-[#8a4e34]"
                                >
                                  missing {signal}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <details className="rounded-xl border border-[var(--line)] bg-white p-5">
        <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">
          Tool status
        </summary>
        <div className="mt-4 space-y-2 text-sm text-[var(--muted)]">
          <p>python3: {tooling.binaries.python3 ? "ready" : "missing"}</p>
          <p>pdftotext: {tooling.binaries.pdftotext ? "ready" : "missing"}</p>
          <p>ocrmypdf: {tooling.binaries.ocrmypdf ? "ready" : "missing"}</p>
          <p>java: {tooling.binaries.java ? "ready" : "missing"}</p>
          <p>pdfbox jar: {tooling.jars.pdfbox ?? "not detected"}</p>
          <p>tika jar: {tooling.jars.tika ?? "not detected"}</p>
        </div>
      </details>
    </main>
  );
}
