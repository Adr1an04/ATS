export interface ResumeBulletLineReview {
  text: string;
  signalCount: number;
  score: number;
  rating: "excellent" | "strong" | "fair" | "weak";
  status: "strong" | "solid" | "needs-detail";
  presentSignals: string[];
  missingSignals: string[];
}

export interface ResumeBulletEntryReview {
  title: string;
  details: string[];
  bullets: ResumeBulletLineReview[];
}

export interface ResumeBulletSectionReview {
  id: "experience" | "projects";
  label: string;
  items: ResumeBulletEntryReview[];
}

export interface ResumeLineBreakdown {
  sections: ResumeBulletSectionReview[];
  totalBullets: number;
  totalEntries: number;
}

const SECTION_PATTERNS = {
  experience: /^\s*(work\s+experience|professional\s+experience|experience|employment)\s*$/i,
  projects: /^\s*(projects|selected\s+projects)\s*$/i,
};

const OTHER_SECTION_PATTERNS = [
  /^\s*(education|academic\s+background)\s*$/i,
  /^\s*(skills|technical\s+skills|core\s+competencies|technical skills)\s*$/i,
  /^\s*(certifications|licenses)\s*$/i,
  /^\s*(activities|leadership|awards)\s*$/i,
];

const ACTION_VERBS = new Set([
  "accelerated",
  "achieved",
  "architected",
  "automated",
  "built",
  "constructed",
  "coordinated",
  "created",
  "deployed",
  "designed",
  "developed",
  "engineered",
  "implemented",
  "improved",
  "integrated",
  "launched",
  "led",
  "managed",
  "negotiated",
  "optimized",
  "reduced",
  "shipped",
  "standardized",
]);

const WEAK_OPENERS = new Set([
  "assisted",
  "helped",
  "participated",
  "responsible",
  "supported",
  "worked",
]);

const TECHNOLOGY_PATTERNS = [
  "angular",
  "asp.net",
  "aws",
  "axum",
  "c#",
  "c++",
  "ci/cd",
  "cuda",
  "datadog",
  "docker",
  "electron",
  "etl",
  "express",
  "fastapi",
  "git",
  "github",
  "gitlab",
  "google cloud",
  "integration tests",
  "java",
  "javascript",
  "kubernetes",
  "linux",
  "mcp",
  "mongodb",
  "next.js",
  "node.js",
  "numpy",
  "opencv",
  "oracle",
  "plantuml",
  "postgresql",
  "prometheus",
  "python",
  "pytorch",
  "random forest",
  "react",
  "redis",
  "rest api",
  "rust",
  "scikit-learn",
  "snowflake",
  "spring boot",
  "sql",
  "sqlite",
  "tauri",
  "tensorflow",
  "tokio",
  "typescript",
];

const OUTCOME_PATTERNS = [
  /\bachiev/i,
  /\baccelerat/i,
  /\bcut\b/i,
  /\bdeliver/i,
  /\beliminat/i,
  /\benabl/i,
  /\bgrew\b/i,
  /\bgrowing\b/i,
  /\bimprov/i,
  /\bincreas/i,
  /\blaunch/i,
  /\boptimiz/i,
  /\bprevent/i,
  /\breduc/i,
  /\bresult/i,
  /\bwin(?:ning)?\b/i,
];

const DATE_RANGE_RE =
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+\d{4}\s*[–-]\s*(?:Present|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\s+\d{4})$/i;
const LOCATION_RE = /([A-Z][A-Za-z .&'-]+,\s*[A-Z]{2})$/;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isBlank(line: string): boolean {
  return normalizeWhitespace(line).length === 0;
}

function isBulletLine(line: string): boolean {
  return /^\s*[•*-]\s+/.test(line);
}

function stripBulletMarker(line: string): string {
  return line.replace(/^\s*[•*-]\s+/, "");
}

function getIndent(line: string): number {
  return (line.match(/^\s*/) ?? [""])[0].length;
}

function isAnySectionHeading(line: string): boolean {
  return [...Object.values(SECTION_PATTERNS), ...OTHER_SECTION_PATTERNS].some((pattern) => pattern.test(line));
}

function extractSectionLines(
  lines: string[],
  sectionId: keyof typeof SECTION_PATTERNS,
): string[] {
  const startIndex = lines.findIndex((line) => SECTION_PATTERNS[sectionId].test(line));
  if (startIndex === -1) {
    return [];
  }

  let endIndex = lines.length;
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    if (isAnySectionHeading(lines[index])) {
      endIndex = index;
      break;
    }
  }

  return lines.slice(startIndex + 1, endIndex);
}

function looksLikeContinuation(line: string, currentText: string): boolean {
  const trimmed = normalizeWhitespace(line);
  if (!trimmed) return false;

  const indent = getIndent(line);
  if (indent >= 4) return true;
  if (/^[a-z0-9(]/.test(trimmed)) return true;
  if (/^[,.;:%)]/.test(trimmed)) return true;
  if (/[,:;/\-]$/.test(currentText)) return true;
  if (/\b(and|or|to|for|with|via|using|into|across|through|from|of|by|in|on|an|a)$/.test(currentText.toLowerCase())) {
    return true;
  }

  return false;
}

function collectBullet(lines: string[], startIndex: number): { text: string; nextIndex: number } {
  let text = normalizeWhitespace(stripBulletMarker(lines[startIndex]));
  let index = startIndex + 1;

  while (index < lines.length) {
    let lookahead = index;
    while (lookahead < lines.length && isBlank(lines[lookahead])) {
      lookahead += 1;
    }

    if (lookahead >= lines.length) {
      return { text, nextIndex: lookahead };
    }

    const nextLine = lines[lookahead];
    if (isBulletLine(nextLine) || isAnySectionHeading(nextLine)) {
      return { text, nextIndex: lookahead };
    }

    if (!looksLikeContinuation(nextLine, text)) {
      return { text, nextIndex: lookahead };
    }

    text = `${text} ${normalizeWhitespace(nextLine)}`.trim();
    index = lookahead + 1;
  }

  return { text, nextIndex: index };
}

function extractDateRange(line: string): string | null {
  const match = line.match(DATE_RANGE_RE);
  return match ? normalizeWhitespace(match[0]) : null;
}

function stripDateRange(line: string): string {
  return normalizeWhitespace(line.replace(DATE_RANGE_RE, ""));
}

function extractLocation(line: string): string | null {
  const match = line.match(LOCATION_RE);
  return match ? normalizeWhitespace(match[1]) : null;
}

function stripLocation(line: string): string {
  return normalizeWhitespace(line.replace(LOCATION_RE, ""));
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function buildEntry(
  sectionId: "experience" | "projects",
  headerLines: string[],
  bullets: ResumeBulletLineReview[],
): ResumeBulletEntryReview {
  if (sectionId === "projects") {
    const first = headerLines[0] ?? "Project";
    const [titlePart, ...rest] = first.split("|");
    const details = [
      rest.join("|").trim(),
      ...headerLines.slice(1),
    ].map(normalizeWhitespace);

    return {
      title: normalizeWhitespace(titlePart),
      details: unique(details),
      bullets,
    };
  }

  const firstLine = headerLines[0] ?? "Experience";
  const secondLine = headerLines[1] ?? "";
  const dateRange = extractDateRange(firstLine) ?? headerLines.map(extractDateRange).find(Boolean) ?? "";
  const location = extractLocation(secondLine) ?? headerLines.map(extractLocation).find(Boolean) ?? "";
  const company = secondLine ? stripLocation(secondLine) : "";
  const remaining = headerLines.slice(2).map(normalizeWhitespace);

  return {
    title: stripDateRange(firstLine) || normalizeWhitespace(firstLine),
    details: unique([company, dateRange, location, ...remaining]),
    bullets,
  };
}

function analyzeBullet(text: string): ResumeBulletLineReview {
  const normalized = normalizeWhitespace(text);
  const lower = normalized.toLowerCase();
  const firstWord = (lower.match(/[a-z][a-z-]*/) ?? [""])[0];
  const hasActionVerb = ACTION_VERBS.has(firstWord) && !WEAK_OPENERS.has(firstWord);
  const hasMetric = /\d/.test(normalized);
  const hasTechnology = TECHNOLOGY_PATTERNS.some((term) => lower.includes(term));
  const hasOutcome = OUTCOME_PATTERNS.some((pattern) => pattern.test(normalized));

  const presentSignals = [
    hasActionVerb ? "action verb" : "",
    hasMetric ? "metric" : "",
    hasTechnology ? "tooling" : "",
    hasOutcome ? "outcome" : "",
  ].filter(Boolean);

  const missingSignals = [
    hasActionVerb ? "" : "action verb",
    hasMetric ? "" : "metric",
    hasTechnology ? "" : "tooling",
    hasOutcome ? "" : "outcome",
  ].filter(Boolean);

  const signalCount = presentSignals.length;
  const score = Math.round((signalCount / 4) * 100);
  const rating =
    score >= 100
      ? "excellent"
      : score >= 75
        ? "strong"
        : score >= 50
          ? "fair"
          : "weak";
  const status =
    signalCount >= 4 ? "strong" : signalCount >= 3 ? "solid" : "needs-detail";

  return {
    text: normalized,
    signalCount,
    score,
    rating,
    status,
    presentSignals,
    missingSignals,
  };
}

function parseSectionEntries(
  sectionId: "experience" | "projects",
  lines: string[],
): ResumeBulletEntryReview[] {
  const entries: ResumeBulletEntryReview[] = [];
  let index = 0;

  while (index < lines.length) {
    while (index < lines.length && isBlank(lines[index])) {
      index += 1;
    }

    if (index >= lines.length) {
      break;
    }

    const headerLines: string[] = [];
    while (index < lines.length && !isBulletLine(lines[index])) {
      if (isAnySectionHeading(lines[index])) {
        break;
      }

      if (!isBlank(lines[index])) {
        headerLines.push(normalizeWhitespace(lines[index]));
      }

      index += 1;
    }

    const bullets: ResumeBulletLineReview[] = [];
    while (index < lines.length) {
      if (isBlank(lines[index])) {
        index += 1;
        continue;
      }

      if (isBulletLine(lines[index])) {
        const bullet = collectBullet(lines, index);
        bullets.push(analyzeBullet(bullet.text));
        index = bullet.nextIndex;
        continue;
      }

      break;
    }

    if (headerLines.length > 0 && bullets.length > 0) {
      entries.push(buildEntry(sectionId, headerLines, bullets));
    } else if (headerLines.length === 0 && bullets.length === 0) {
      index += 1;
    }
  }

  return entries;
}

export function analyzeResumeLineBreakdown(text: string): ResumeLineBreakdown {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\x0c/g, "\n")
    .split("\n");

  const parsedSections = [
    {
      id: "experience",
      label: "Experiences",
      items: parseSectionEntries("experience", extractSectionLines(lines, "experience")),
    },
    {
      id: "projects",
      label: "Projects",
      items: parseSectionEntries("projects", extractSectionLines(lines, "projects")),
    },
  ] satisfies ResumeBulletSectionReview[];

  const sections = parsedSections.filter((section) => section.items.length > 0);

  const totalEntries = sections.reduce((sum, section) => sum + section.items.length, 0);
  const totalBullets = sections.reduce(
    (sum, section) =>
      sum + section.items.reduce((itemSum, item) => itemSum + item.bullets.length, 0),
    0,
  );

  return {
    sections,
    totalBullets,
    totalEntries,
  };
}
