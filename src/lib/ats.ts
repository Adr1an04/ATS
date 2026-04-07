import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

export type ParserState = "ready" | "missing" | "optional";

export interface ParserAvailability {
  name: string;
  label: string;
  state: ParserState;
  detail: string;
}

export interface ToolingStatus {
  binaries: {
    python3: boolean;
    pdftotext: boolean;
    ocrmypdf: boolean;
    java: boolean;
  };
  jars: {
    pdfbox: string | null;
    tika: string | null;
  };
  parsers: ParserAvailability[];
}

export interface AtsParserReport {
  name: string;
  label: string;
  status: string;
  text_path: string | null;
  text: string;
  error: string | null;
  command: string[];
  score: number;
  metrics: {
    char_count?: number;
    word_count?: number;
    line_count?: number;
    unique_word_count?: number;
    emails?: string[];
    phones?: string[];
    urls?: string[];
    linkedin_urls?: string[];
    github_urls?: string[];
    sections_found?: string[];
    keyword_hits?: Record<string, boolean>;
    keyword_coverage?: number;
    extracted_cleanly?: boolean;
    likely_fragmented?: boolean;
    short_line_ratio?: number;
    fragment_ratio?: number;
    symbol_noise_ratio?: number;
    component_scores?: Record<string, number>;
  };
  warnings: string[];
}

export interface AtsReport {
  pdf_path: string;
  outdir: string;
  generated_at: string;
  keywords: string[];
  overall_score: number;
  average_parser_score: number;
  average_similarity: number;
  best_parser: string | null;
  weakest_parser: string | null;
  parsers: AtsParserReport[];
  comparisons: {
    pairwise_similarity: Record<string, number>;
  };
}

export interface AnalyzeResult {
  report: AtsReport;
  texts: Record<string, string>;
  runId: string;
  runDir: string;
  tooling: ToolingStatus;
  stdout: string;
  stderr: string;
  resolvedKeywords: string[];
  keywordSource: KeywordSource;
  jobMatchScore: number | null;
  parseReadinessScore: number | null;
  parserConsistencyScore: number | null;
}

export interface StoredRunSummary {
  runId: string;
  runDir: string;
  pdfName: string;
  generatedAt: string | null;
  overallScore: number | null;
  bestParser: string | null;
}

export interface StoredRunParserLog {
  name: string;
  label: string;
  status: string;
  score: number;
  command: string[];
  warnings: string[];
  textPath: string | null;
  text: string | null;
}

export interface StoredRunDetails extends StoredRunSummary {
  report: AtsReport | null;
  reportMarkdown: string | null;
  jobDescription: string | null;
  keywords: string | null;
  analysisCommand: string | null;
  stdoutLog: string | null;
  stderrLog: string | null;
  parserLogs: StoredRunParserLog[];
}

export interface AnalyzeOptions {
  fileName: string;
  fileBuffer: Buffer;
  keywords?: string[];
  jobDescription?: string;
  pdfboxJarPath?: string;
  tikaJarPath?: string;
}

export type KeywordSource = "none" | "manual" | "job_description" | "combined";

export interface KeywordResolution {
  keywords: string[];
  source: KeywordSource;
}

const ROOT = process.cwd();
const LOCAL_DIR = path.join(ROOT, ".local");
const RUNS_DIR = path.join(LOCAL_DIR, "runs");
const UPLOADS_DIR = path.join(LOCAL_DIR, "uploads");
const PDFBOX_PATTERNS = [/^pdfbox-app.*\.jar$/i, /^pdfbox.*\.jar$/i];
const TIKA_PATTERNS = [/^tika-app.*\.jar$/i, /^tika-app-standard.*\.jar$/i];
const STOPWORDS = new Set([
  "a",
  "about",
  "across",
  "after",
  "all",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "because",
  "build",
  "building",
  "by",
  "candidate",
  "candidates",
  "company",
  "create",
  "day",
  "degree",
  "develop",
  "development",
  "do",
  "each",
  "ensure",
  "for",
  "from",
  "have",
  "help",
  "in",
  "into",
  "is",
  "job",
  "knowledge",
  "looking",
  "must",
  "of",
  "on",
  "or",
  "our",
  "preferred",
  "requirements",
  "responsible",
  "role",
  "skills",
  "some",
  "strong",
  "such",
  "team",
  "teams",
  "that",
  "the",
  "their",
  "this",
  "to",
  "using",
  "we",
  "will",
  "with",
  "work",
  "working",
  "years",
  "you",
  "your",
]);
const GENERIC_TERMS = new Set([
  "ability",
  "applications",
  "backend",
  "business",
  "collaboration",
  "collaborate",
  "communication",
  "computer",
  "data",
  "design",
  "engineering",
  "environment",
  "experience",
  "features",
  "management",
  "problem",
  "problems",
  "process",
  "processes",
  "product",
  "project",
  "projects",
  "research",
  "science",
  "seat",
  "software",
  "solutions",
  "systems",
  "technical",
  "training",
]);
const KEYWORD_LIBRARY = [
  "python",
  "java",
  "javascript",
  "typescript",
  "web application",
  "web applications",
  "full stack",
  "full-stack",
  "c",
  "c++",
  "c#",
  "go",
  "rust",
  "ruby",
  "php",
  "swift",
  "kotlin",
  "sql",
  "mysql",
  "postgresql",
  "mongodb",
  "redis",
  "snowflake",
  "bigquery",
  "react",
  "next.js",
  "node.js",
  "express",
  "django",
  "flask",
  "fastapi",
  "spring",
  "spring boot",
  "tailwind",
  "docker",
  "kubernetes",
  "terraform",
  "linux",
  "git",
  "figma",
  "design systems",
  "interaction design",
  "github actions",
  "ci/cd",
  "rest api",
  "restful api",
  "apis",
  "graphql",
  "microservices",
  "etl",
  "data pipelines",
  "data analysis",
  "data engineering",
  "machine learning",
  "deep learning",
  "natural language processing",
  "nlp",
  "computer vision",
  "jax",
  "pandas",
  "numpy",
  "pytorch",
  "tensorflow",
  "scikit-learn",
  "spark",
  "airflow",
  "aws",
  "azure",
  "gcp",
  "serverless",
  "edge computing",
  "cloud computing",
  "distributed systems",
  "system design",
  "systems design",
  "backend",
  "front end",
  "frontend",
  "embedded systems",
  "security",
  "cybersecurity",
  "robotics",
  "robot learning",
  "humanoid robotics",
  "whole-body control",
  "loco-manipulation",
  "learning from demonstration",
  "sim-to-real",
  "simulation",
  "robot hardware",
  "proprioception",
  "product management",
  "project management",
  "stakeholder management",
  "agile",
  "scrum",
  "testing",
  "test automation",
  "quality assurance",
  "automation",
  "llms",
  "prompt engineering",
  "ai-assisted coding",
  "ai-assisted development",
  "opencv",
  "ros2",
  "kafka",
];
const JOB_STOP_MARKERS = [
  "apply for this job",
  "indicates a required field",
  "candidate privacy policy",
  "voluntary self-identification",
  "form cc-305",
  "powered by",
];
const LOW_SIGNAL_SECTION_MARKERS = [
  "what we provide",
  "what makes cloudflare special",
  "about us",
  "equal opportunity employer",
  "reasonable accommodations",
];
const PRIORITY_SECTION_MARKERS = [
  "about the role",
  "what you'll build & do",
  "what you’ll build & do",
  "requirements & qualifications",
  "minimum requirements",
  "preferred qualifications",
  "about the work",
  "about you",
  "preferred skills and experience",
  "the team's vision",
  "the team’s vision",
];
const BLOCKED_KEYWORD_PATTERNS = [
  /active duty/i,
  /air service/i,
  /candidate privacy/i,
  /equal employment/i,
  /employment opportunity/i,
  /ground naval/i,
  /internship select/i,
  /military/i,
  /reasonable accommodation/i,
  /self-identification/i,
  /u\.s\./i,
  /veteran/i,
];

async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

async function readTextIfExists(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeKeyword(keyword: string): string {
  return keyword
    .trim()
    .toLowerCase()
    .replace(/\bback-end\b/g, "backend")
    .replace(/\bfront-end\b/g, "frontend")
    .replace(/^[^a-z0-9+#/]+|[^a-z0-9+#/]+$/g, "")
    .replace(/\s+/g, " ");
}

function splitKeywordString(raw: string): string[] {
  return raw
    .split(/[,\n;]/)
    .map((item) => normalizeKeyword(item))
    .filter(Boolean);
}

function countOccurrences(text: string, keyword: string): number {
  const escaped = escapeRegex(keyword).replace(/\\ /g, "\\s+");
  const pattern = new RegExp(`(^|[^a-z0-9])(${escaped})(?=$|[^a-z0-9])`, "gi");
  return [...text.matchAll(pattern)].length;
}

export function extractKeywordsFromJobDescription(jobDescription: string): string[] {
  const normalized = sanitizeJobDescription(jobDescription)
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/[()]/g, " ");

  const foundLibraryTerms = KEYWORD_LIBRARY
    .map((keyword) => ({
      keyword,
      count: countOccurrences(normalized, keyword),
    }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => right.count - left.count || right.keyword.length - left.keyword.length)
    .map((entry) => entry.keyword);

  const words = normalized.match(/[a-z0-9][a-z0-9+#/-]*/g) ?? [];
  const bigramCounts = new Map<string, number>();

  for (let index = 0; index < words.length; index += 1) {
    const first = words[index];
    const second = words[index + 1];
    if (!second) continue;

    if (
      first.length >= 3 &&
      second.length >= 3 &&
      !STOPWORDS.has(first) &&
      !STOPWORDS.has(second) &&
      !GENERIC_TERMS.has(first) &&
      !GENERIC_TERMS.has(second)
    ) {
      const phrase = `${first} ${second}`;
      bigramCounts.set(phrase, (bigramCounts.get(phrase) ?? 0) + 1);
    }
  }

  const fallbackTerms = [
    ...[...bigramCounts.entries()]
      .filter(([, count]) => count >= 2)
      .sort((left, right) => right[1] - left[1] || right[0].length - left[0].length)
      .map(([phrase]) => phrase),
  ];

  return [
    ...new Set(
      [...foundLibraryTerms, ...fallbackTerms]
        .map(normalizeKeyword)
        .filter(Boolean)
        .filter((keyword) => keyword.length >= 3)
        .filter((keyword) => !BLOCKED_KEYWORD_PATTERNS.some((pattern) => pattern.test(keyword)))
        .filter((keyword) => !GENERIC_TERMS.has(keyword)),
    ),
  ].slice(0, 16);
}

export function sanitizeJobDescription(jobDescription: string): string {
  const lines = jobDescription
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const beforeApplication = [];
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (JOB_STOP_MARKERS.some((marker) => lower.includes(marker))) {
      break;
    }
    if (lower === "select..." || lower.startsWith("accepted file types:")) {
      break;
    }
    beforeApplication.push(line);
  }

  const prioritized: string[] = [];
  let collecting = false;

  for (const line of beforeApplication) {
    const lower = line.toLowerCase();

    if (PRIORITY_SECTION_MARKERS.some((marker) => lower === marker)) {
      collecting = true;
      prioritized.push(line);
      continue;
    }

    if (LOW_SIGNAL_SECTION_MARKERS.some((marker) => lower === marker)) {
      collecting = false;
      continue;
    }

    if (collecting) {
      prioritized.push(line);
    }
  }

  const finalLines = prioritized.length > 0 ? prioritized : beforeApplication;
  return finalLines.join("\n");
}

export function resolveKeywords(input: {
  manualKeywords?: string;
  jobDescription?: string;
}): KeywordResolution {
  const manual = splitKeywordString(input.manualKeywords ?? "");
  const fromJob = input.jobDescription?.trim()
    ? extractKeywordsFromJobDescription(input.jobDescription)
    : [];

  if (manual.length > 0 && fromJob.length > 0) {
    return {
      keywords: [...new Set([...fromJob, ...manual])],
      source: "combined",
    };
  }
  if (fromJob.length > 0) {
    return { keywords: fromJob, source: "job_description" };
  }
  if (manual.length > 0) {
    return { keywords: manual, source: "manual" };
  }
  return { keywords: [], source: "none" };
}

export function computeJobMatchScore(report: AtsReport): number | null {
  if (report.keywords.length === 0) {
    return null;
  }

  const coverageValues = report.parsers
    .filter((parser) => parser.status === "ok")
    .map((parser) => parser.metrics.keyword_coverage)
    .filter((value): value is number => typeof value === "number");

  if (coverageValues.length === 0) {
    return null;
  }

  const total = coverageValues.reduce((sum, value) => sum + value, 0);
  return Number((total / coverageValues.length).toFixed(2));
}

export function computeParseReadinessScore(report: AtsReport): number | null {
  const parserValues = report.parsers
    .filter((parser) => parser.status === "ok")
    .map((parser) => parser.metrics.component_scores)
    .filter((scores): scores is Record<string, number> => Boolean(scores))
    .map((scores) =>
      scores.extraction * 0.35 +
      scores.contact * 0.2 +
      scores.sections * 0.2 +
      scores.reading_order * 0.25,
    );

  if (parserValues.length === 0) {
    return null;
  }

  const total = parserValues.reduce((sum, value) => sum + value, 0);
  return Number((total / parserValues.length).toFixed(2));
}

export function computeParserConsistencyScore(report: AtsReport): number | null {
  const similarities = Object.values(report.comparisons.pairwise_similarity);
  if (similarities.length === 0) {
    return null;
  }
  const total = similarities.reduce((sum, value) => sum + value, 0);
  return Number((total / similarities.length).toFixed(2));
}

function sanitizeStem(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "resume";
}

function formatCommandLine(parts: string[]): string {
  return parts
    .map((part) => (/[\s"'`$]/.test(part) ? JSON.stringify(part) : part))
    .join(" ");
}

function parseStoredRunId(runId: string): string | null {
  return /^[A-Za-z0-9._-]+$/.test(runId) ? runId : null;
}

function runProcess(command: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function commandExists(command: string, args: string[]): Promise<boolean> {
  try {
    const result = await runProcess(command, args);
    return result.code === 0 || Boolean(result.stdout.trim() || result.stderr.trim());
  } catch {
    return false;
  }
}

async function fileExists(filePath: string | null | undefined): Promise<boolean> {
  if (!filePath) return false;
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readStoredReport(runDir: string): Promise<AtsReport | null> {
  const reportRaw = await readTextIfExists(path.join(runDir, "report.json"));
  if (!reportRaw) {
    return null;
  }

  try {
    return JSON.parse(reportRaw) as AtsReport;
  } catch {
    return null;
  }
}

function createStoredRunSummary(runId: string, report: AtsReport | null): StoredRunSummary {
  const fallbackPdfName = `${runId.split("-").slice(6).join("-") || runId}.pdf`;

  return {
    runId,
    runDir: path.join(RUNS_DIR, runId),
    pdfName: report?.pdf_path ? path.basename(report.pdf_path) : fallbackPdfName,
    generatedAt: report?.generated_at ?? null,
    overallScore: report?.overall_score ?? null,
    bestParser: report?.best_parser ?? null,
  };
}

export async function listStoredRuns(limit = 12): Promise<StoredRunSummary[]> {
  await ensureDir(RUNS_DIR);

  const entries = await fs.readdir(RUNS_DIR, { withFileTypes: true });
  const runIds = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse()
    .slice(0, limit);

  return Promise.all(
    runIds.map(async (runId) => {
      const runDir = path.join(RUNS_DIR, runId);
      const report = await readStoredReport(runDir);
      return createStoredRunSummary(runId, report);
    }),
  );
}

export async function getStoredRunDetails(runId?: string): Promise<StoredRunDetails | null> {
  await ensureDir(RUNS_DIR);

  const resolvedRunId = runId
    ? parseStoredRunId(runId)
    : (await listStoredRuns(1))[0]?.runId ?? null;

  if (!resolvedRunId) {
    return null;
  }

  const runDir = path.join(RUNS_DIR, resolvedRunId);
  if (!(await fileExists(runDir))) {
    return null;
  }

  const report = await readStoredReport(runDir);
  const parserLogs = report
    ? await Promise.all(
        report.parsers.map(async (parser) => ({
          name: parser.name,
          label: parser.label,
          status: parser.status,
          score: parser.score,
          command: parser.command,
          warnings: parser.warnings,
          textPath: parser.text_path,
          text: parser.text_path ? await readTextIfExists(parser.text_path) : null,
        })),
      )
    : [];

  return {
    ...createStoredRunSummary(resolvedRunId, report),
    report,
    reportMarkdown: await readTextIfExists(path.join(runDir, "report.md")),
    jobDescription: await readTextIfExists(path.join(runDir, "job_description.txt")),
    keywords: await readTextIfExists(path.join(runDir, "keywords.txt")),
    analysisCommand: await readTextIfExists(path.join(runDir, "analysis-command.txt")),
    stdoutLog: await readTextIfExists(path.join(runDir, "stdout.log")),
    stderrLog: await readTextIfExists(path.join(runDir, "stderr.log")),
    parserLogs,
  };
}

async function walkForMatch(
  roots: string[],
  patterns: RegExp[],
  depth = 2,
): Promise<string | null> {
  for (const root of roots) {
    const candidate = await searchDir(root, patterns, depth);
    if (candidate) return candidate;
  }
  return null;
}

async function searchDir(dirPath: string, patterns: RegExp[], depth: number): Promise<string | null> {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && patterns.some((pattern) => pattern.test(entry.name))) {
        return path.join(dirPath, entry.name);
      }
    }
    if (depth <= 0) return null;
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith(".")) {
        const found = await searchDir(path.join(dirPath, entry.name), patterns, depth - 1);
        if (found) return found;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function detectJarCandidates(): Promise<{ pdfbox: string | null; tika: string | null }> {
  const roots = [
    ROOT,
    path.join(ROOT, "tools"),
    path.join(ROOT, "vendor"),
    path.join(ROOT, "jars"),
    path.join(os.homedir(), "Downloads"),
  ];
  const [pdfbox, tika] = await Promise.all([
    walkForMatch(roots, PDFBOX_PATTERNS, 2),
    walkForMatch(roots, TIKA_PATTERNS, 2),
  ]);
  return { pdfbox, tika };
}

export async function getToolingStatus(overrides?: {
  pdfboxJarPath?: string;
  tikaJarPath?: string;
}): Promise<ToolingStatus> {
  const binaries = {
    python3: await commandExists("python3", ["--version"]),
    pdftotext: await commandExists("pdftotext", ["-v"]),
    ocrmypdf: await commandExists("ocrmypdf", ["--version"]),
    java: await commandExists("java", ["-version"]),
  };

  const detectedJars = await detectJarCandidates();
  const pdfbox = overrides?.pdfboxJarPath && (await fileExists(overrides.pdfboxJarPath))
    ? overrides.pdfboxJarPath
    : detectedJars.pdfbox;
  const tika = overrides?.tikaJarPath && (await fileExists(overrides.tikaJarPath))
    ? overrides.tikaJarPath
    : detectedJars.tika;

  return {
    binaries,
    jars: { pdfbox, tika },
    parsers: [
      {
        name: "pdftotext",
        label: "Poppler pdftotext",
        state: binaries.pdftotext ? "ready" : "missing",
        detail: binaries.pdftotext ? "Installed and ready." : "Install poppler to enable this parser.",
      },
      {
        name: "pdfbox",
        label: "Apache PDFBox",
        state: binaries.java && pdfbox ? "ready" : "optional",
        detail:
          binaries.java && pdfbox
            ? `Jar found at ${pdfbox}`
            : "Auto-detects when Java and a PDFBox app jar are available.",
      },
      {
        name: "tika",
        label: "Apache Tika",
        state: binaries.java && tika ? "ready" : "optional",
        detail:
          binaries.java && tika
            ? `Jar found at ${tika}`
            : "Auto-detects when Java and a Tika app jar are available.",
      },
      {
        name: "ocrmypdf_pdftotext",
        label: "OCRmyPDF + pdftotext",
        state: binaries.ocrmypdf && binaries.pdftotext ? "ready" : "optional",
        detail:
          binaries.ocrmypdf && binaries.pdftotext
            ? "Installed and ready for scanned PDFs."
            : "Needs both ocrmypdf and pdftotext for OCR fallback.",
      },
    ],
  };
}

export async function runAnalysis(options: AnalyzeOptions): Promise<AnalyzeResult> {
  await ensureDir(LOCAL_DIR);
  await ensureDir(RUNS_DIR);
  await ensureDir(UPLOADS_DIR);

  const tooling = await getToolingStatus({
    pdfboxJarPath: options.pdfboxJarPath,
    tikaJarPath: options.tikaJarPath,
  });

  if (!tooling.binaries.python3) {
    throw new Error("python3 is not available on this machine.");
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const runId = `${timestamp}-${sanitizeStem(options.fileName)}`;
  const runDir = path.join(RUNS_DIR, runId);
  await ensureDir(runDir);

  const inputName = options.fileName.toLowerCase().endsWith(".pdf")
    ? options.fileName
    : `${options.fileName}.pdf`;
  const pdfPath = path.join(UPLOADS_DIR, `${runId}-${path.basename(inputName)}`);
  await fs.writeFile(pdfPath, options.fileBuffer);

  const args = [
    path.join(ROOT, "ats_resume_tester.py"),
    pdfPath,
    "--outdir",
    runDir,
  ];

  if (options.jobDescription?.trim()) {
    await fs.writeFile(path.join(runDir, "job_description.txt"), options.jobDescription.trim(), "utf-8");
  }

  if (options.keywords && options.keywords.length > 0) {
    const keywordString = options.keywords.join(", ");
    await fs.writeFile(path.join(runDir, "keywords.txt"), keywordString, "utf-8");
    args.push("--keywords", keywordString);
  }
  if (tooling.jars.pdfbox) {
    args.push("--pdfbox-jar", tooling.jars.pdfbox);
  }
  if (tooling.jars.tika) {
    args.push("--tika-jar", tooling.jars.tika);
  }

  await fs.writeFile(
    path.join(runDir, "analysis-command.txt"),
    formatCommandLine(["python3", ...args]),
    "utf-8",
  );
  const result = await runProcess("python3", args);
  await Promise.all([
    fs.writeFile(path.join(runDir, "stdout.log"), result.stdout, "utf-8"),
    fs.writeFile(path.join(runDir, "stderr.log"), result.stderr, "utf-8"),
  ]);
  const reportPath = path.join(runDir, "report.json");

  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || result.stdout.trim() || "The ATS analysis command failed.");
  }

  const reportRaw = await fs.readFile(reportPath, "utf-8");
  const report = JSON.parse(reportRaw) as AtsReport;

  const texts = Object.fromEntries(
    await Promise.all(
      report.parsers
        .filter((parser) => parser.text_path)
        .map(async (parser) => {
          const text = await fs.readFile(parser.text_path as string, "utf-8");
          return [parser.name, text] as const;
        }),
    ),
  );

  return {
    report,
    texts,
    runId,
    runDir,
    tooling,
    stdout: result.stdout,
    stderr: result.stderr,
    resolvedKeywords: report.keywords,
    keywordSource: "none",
    jobMatchScore: computeJobMatchScore(report),
    parseReadinessScore: computeParseReadinessScore(report),
    parserConsistencyScore: computeParserConsistencyScore(report),
  };
}
