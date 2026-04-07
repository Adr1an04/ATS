import { expect, test, type APIRequestContext } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

import type { AnalyzeResult, AtsParserReport } from "../../src/lib/ats";

import { MADE_UP_JOBS, type JobScenario } from "./fixtures";

const RESUME_PATH = path.join(process.cwd(), "tests", "fixtures", "generated", "sample-resume.pdf");
const REQUIRED_PARSERS = ["pdftotext", "pdfbox", "tika", "ocrmypdf_pdftotext"] as const;

type AnalyzerResponse = AnalyzeResult & { error?: string };

test.describe.configure({ mode: "serial" });

async function readResumeBuffer(): Promise<Buffer> {
  try {
    await fs.access(RESUME_PATH);
  } catch {
    execFileSync("node", ["scripts/generate-sample-resume.mjs"], {
      cwd: process.cwd(),
      stdio: "inherit",
    });
  }
  return fs.readFile(RESUME_PATH);
}

async function postAnalysis(
  request: APIRequestContext,
  scenario: JobScenario,
): Promise<AnalyzeResult> {
  const resumeBuffer = await readResumeBuffer();
  const response = await request.post("/api/analyze", {
    multipart: {
      resume: {
        name: path.basename(RESUME_PATH),
        mimeType: "application/pdf",
        buffer: resumeBuffer,
      },
      jobDescription: scenario.jobDescription,
      keywords: scenario.extraKeywords ?? "",
    },
    timeout: 180_000,
  });

  const payload = (await response.json()) as AnalyzerResponse;
  expect(response.ok(), payload.error ?? "analysis request failed").toBeTruthy();
  expect(payload.error).toBeUndefined();
  return payload;
}

function assertToolingReady(analysis: AnalyzeResult): void {
  expect(analysis.tooling.binaries.python3).toBe(true);
  expect(analysis.tooling.binaries.pdftotext).toBe(true);
  expect(analysis.tooling.binaries.ocrmypdf).toBe(true);
  expect(analysis.tooling.binaries.java).toBe(true);
  expect(analysis.tooling.jars.pdfbox).toBeTruthy();
  expect(analysis.tooling.jars.tika).toBeTruthy();
}

function expectParserHealthy(parser: AtsParserReport): void {
  expect(parser.status).toBe("ok");
  expect(parser.text_path).toBeTruthy();
  expect(parser.text.trim().length).toBeGreaterThan(300);
  expect(parser.score).toBeGreaterThan(70);
  expect(parser.metrics.sections_found ?? []).toEqual(
    expect.arrayContaining(["experience", "education", "skills", "projects"]),
  );
  expect(parser.metrics.extracted_cleanly).toBe(true);
  expect(parser.metrics.likely_fragmented).toBe(false);
}

async function assertRunArtifacts(analysis: AnalyzeResult): Promise<void> {
  await expect(fs.access(analysis.runDir)).resolves.toBeUndefined();
  await expect(fs.access(path.join(analysis.runDir, "analysis-command.txt"))).resolves.toBeUndefined();
  await expect(fs.access(path.join(analysis.runDir, "report.json"))).resolves.toBeUndefined();
  await expect(fs.access(path.join(analysis.runDir, "report.md"))).resolves.toBeUndefined();
  await expect(fs.access(path.join(analysis.runDir, "stdout.log"))).resolves.toBeUndefined();
  await expect(fs.access(path.join(analysis.runDir, "stderr.log"))).resolves.toBeUndefined();
  await expect(fs.access(path.join(analysis.runDir, "job_description.txt"))).resolves.toBeUndefined();

  if (analysis.resolvedKeywords.length > 0) {
    await expect(fs.access(path.join(analysis.runDir, "keywords.txt"))).resolves.toBeUndefined();
  }
}

test("API analysis runs the full parser stack for a strong frontend fit", async ({ request }) => {
  const analysis = await postAnalysis(request, MADE_UP_JOBS.frontendPlatform);

  assertToolingReady(analysis);
  expect(analysis.keywordSource).toBe("job_description");
  expect(analysis.resolvedKeywords).toEqual(
    expect.arrayContaining(MADE_UP_JOBS.frontendPlatform.expectedKeywords),
  );
  expect(analysis.jobMatchScore).not.toBeNull();
  expect(
    (analysis.jobMatchScore ?? 0) >= (MADE_UP_JOBS.frontendPlatform.minimumJobMatchScore ?? 0),
  ).toBe(true);
  expect(analysis.parseReadinessScore).not.toBeNull();
  expect((analysis.parseReadinessScore ?? 0) > 75).toBe(true);
  expect(analysis.parserConsistencyScore).not.toBeNull();
  expect((analysis.parserConsistencyScore ?? 0) > 90).toBe(true);
  expect(analysis.report.best_parser).toBeTruthy();
  expect(analysis.report.parsers).toHaveLength(REQUIRED_PARSERS.length);
  expect(analysis.report.parsers.map((parser) => parser.name).sort()).toEqual(
    [...REQUIRED_PARSERS].sort(),
  );
  expect(Object.keys(analysis.texts).sort()).toEqual([...REQUIRED_PARSERS].sort());

  for (const parser of analysis.report.parsers) {
    expectParserHealthy(parser);
  }

  await assertRunArtifacts(analysis);
});

test("API merges manual keywords with fabricated AI ops requirements", async ({ request }) => {
  const analysis = await postAnalysis(request, MADE_UP_JOBS.aiOps);

  assertToolingReady(analysis);
  expect(analysis.keywordSource).toBe("combined");
  expect(analysis.resolvedKeywords).toEqual(expect.arrayContaining(MADE_UP_JOBS.aiOps.expectedKeywords));
  expect(analysis.report.keywords).toEqual(expect.arrayContaining(["mcp", "datadog", "plantuml"]));
  expect(analysis.jobMatchScore).not.toBeNull();
  expect((analysis.jobMatchScore ?? 0) >= (MADE_UP_JOBS.aiOps.minimumJobMatchScore ?? 0)).toBe(true);

  await assertRunArtifacts(analysis);
});

test("An intentionally weak robotics fit scores below the strong frontend fit", async ({ request }) => {
  const strongAnalysis = await postAnalysis(request, MADE_UP_JOBS.frontendPlatform);
  const weakAnalysis = await postAnalysis(request, MADE_UP_JOBS.roboticsResearch);

  expect(strongAnalysis.keywordSource).toBe("job_description");
  expect(weakAnalysis.keywordSource).toBe("job_description");
  expect(weakAnalysis.resolvedKeywords).toEqual(
    expect.arrayContaining(MADE_UP_JOBS.roboticsResearch.expectedKeywords),
  );
  expect(strongAnalysis.jobMatchScore).not.toBeNull();
  expect(weakAnalysis.jobMatchScore).not.toBeNull();
  expect((strongAnalysis.jobMatchScore ?? 0) > (weakAnalysis.jobMatchScore ?? 0)).toBe(true);
  expect(strongAnalysis.parseReadinessScore).toBe(weakAnalysis.parseReadinessScore);
  expect(strongAnalysis.report.overall_score).toBeGreaterThan(weakAnalysis.report.overall_score);
});

test("UI upload flow renders the saved analysis summary", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "ATS score" })).toBeVisible();
  await expect(page.getByRole("link", { name: "logs" })).toHaveAttribute("href", "/logs");
  await page.getByLabel("Resume PDF").setInputFiles(RESUME_PATH);
  await page.getByLabel("Job description").fill(MADE_UP_JOBS.frontendPlatform.jobDescription);
  await page.getByLabel("Extra keywords (optional)").fill("");
  await page.getByRole("button", { name: "Run analysis" }).click();

  await expect(page.getByText("Selected file:")).toContainText(path.basename(RESUME_PATH));
  await expect(page.getByText("Job match score")).toBeVisible({ timeout: 180_000 });
  await expect(page.getByText(/ATS parse score:/)).toBeVisible();
  await expect(page.getByText(/Best parser:/)).toBeVisible();
  await expect(page.getByText(/Keyword source:/)).toContainText("job description");
  await expect(page.getByText(/Keywords used:/)).toContainText("react");
  await expect(page.getByText(/Saved run:/)).toBeVisible();
  await expect(page.getByText(/Common resume sections detected: 4\/5 scored headings\./)).toBeVisible();
  await expect(page.getByText(/Parser used for explanation:/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resume line breakdown" })).toBeVisible();
  await expect(page.getByText("Experiences (2)")).toBeVisible();
  await expect(page.getByText("Projects (2)")).toBeVisible();
  await expect(
    page.getByText(/Built internal web application features in React, Next\.js, and TypeScript/),
  ).toBeVisible();
  await expect(page.getByText(/4\/4 signals/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "logs" })).toHaveAttribute("href", /\/logs\?run=/);
});

test("Logs link opens the saved run log page", async ({ page }) => {
  await page.goto("/");

  await page.getByLabel("Resume PDF").setInputFiles(RESUME_PATH);
  await page.getByLabel("Job description").fill(MADE_UP_JOBS.frontendPlatform.jobDescription);
  await page.getByRole("button", { name: "Run analysis" }).click();

  await expect(page.getByText("Job match score")).toBeVisible({ timeout: 180_000 });
  await page.getByRole("link", { name: "logs" }).click();

  await expect(page).toHaveURL(/\/logs\?run=/);
  await expect(page.getByRole("heading", { name: "Run logs" })).toBeVisible();
  await expect(page.getByText("Resume output by framework")).toBeVisible();
  await expect(page.getByRole("link", { name: "Poppler pdftotext" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Apache PDFBox" })).toBeVisible();
  await expect(page.getByText(/Built internal web application features in React, Next\.js, and TypeScript/)).toBeVisible();
  await expect(page.getByText("Analysis command")).toBeVisible();
  await expect(page.getByText("stdout.log")).toBeVisible();
  await expect(page.getByText("stderr.log")).toBeVisible();
  await expect(page.getByText("Parser command logs")).toBeVisible();
});
