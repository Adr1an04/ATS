import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GENERATED_FIXTURE_DIR, ensureDir } from "./lib/project-tools.mjs";

const __filename = fileURLToPath(import.meta.url);
const SAMPLE_RESUME_PATH = path.join(GENERATED_FIXTURE_DIR, "sample-resume.pdf");

const SAMPLE_RESUME_LINES = [
  "Alex Parker",
  "alex.parker@example.com | linkedin.com/in/alexparker | github.com/alexparker | alexparker.dev | (555) 234-9876",
  "",
  "Education",
  "Example State University | Orlando, FL",
  "Bachelor of Science in Computer Science | Expected Grad: May 2027",
  "",
  "Experience",
  "Software Engineer Intern | Acme Platforms | May 2025 - Present",
  "- Built internal web application features in React, Next.js, and TypeScript, reducing manual triage time by 35%.",
  "- Shipped Node.js REST APIs with PostgreSQL, deployment automation, and shared Git workflows for engineering teams.",
  "",
  "Platform Engineer Intern | Orbit Systems | Jan 2025 - Apr 2025",
  "- Developed FastAPI services and Redis-backed caches for AI-assisted development tooling, reducing latency by 22%.",
  "- Owned CI/CD quality checks and meaningful commit reviews across a shared monorepo used by eight engineers.",
  "",
  "Projects",
  "Launchpad | React, Next.js, TypeScript, Tailwind, Vercel",
  "- Built and deployed a production web application for internship operations with serverless hosting and role-based access.",
  "- Designed reusable admin flows and systems design artifacts for sprint planning and API operations.",
  "",
  "Atlas Agents | Python, FastAPI, MCP, Docker, Datadog, PlantUML",
  "- Built AI-assisted development workflows with API integrations, architecture diagrams, and parser debugging utilities.",
  "- Added observability dashboards, Docker services, and ATS-style evaluation tooling for internal releases.",
  "",
  "Technical Skills",
  "Languages: TypeScript, JavaScript, Python, SQL, Rust",
  "Frameworks: React, Next.js, Node.js, FastAPI, Tailwind",
  "Tools / Platforms: Git, Docker, PostgreSQL, AWS, Redis, Cursor, Playwright, Vercel",
];

function escapePdfText(text) {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function buildPdf(lines) {
  const textBody = lines
    .map((line, index) => {
      if (index === 0) {
        return `(${escapePdfText(line)}) Tj`;
      }
      if (line.length === 0) {
        return "T*";
      }
      return `T* (${escapePdfText(line)}) Tj`;
    })
    .join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(`BT\n/F1 11 Tf\n50 760 Td\n14 TL\n${textBody}\nET`, "utf8")} >>\nstream\nBT\n/F1 11 Tf\n50 760 Td\n14 TL\n${textBody}\nET\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let index = 1; index < offsets.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
}

export async function generateSampleResumePdf(force = false) {
  await ensureDir(GENERATED_FIXTURE_DIR);
  if (!force) {
    try {
      await fs.access(SAMPLE_RESUME_PATH);
      return SAMPLE_RESUME_PATH;
    } catch {
      // fall through
    }
  }

  await fs.writeFile(SAMPLE_RESUME_PATH, buildPdf(SAMPLE_RESUME_LINES));
  return SAMPLE_RESUME_PATH;
}

if (process.argv[1] === __filename) {
  const force = process.argv.includes("--force");
  const pdfPath = await generateSampleResumePdf(force);
  console.log(`Generated ${pdfPath}`);
}
