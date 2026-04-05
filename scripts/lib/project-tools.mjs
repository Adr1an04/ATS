import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(__dirname, "../..");
export const TOOLS_DIR = path.join(ROOT, "tools");
export const GENERATED_FIXTURE_DIR = path.join(ROOT, "tests", "fixtures", "generated");
export const MIN_NODE_VERSION = "20.9.0";
export const PDFBOX_VERSION = "3.0.7";
export const TIKA_VERSION = "3.3.0";

export const JAR_DOWNLOADS = [
  {
    name: "PDFBox",
    version: PDFBOX_VERSION,
    filename: `pdfbox-app-${PDFBOX_VERSION}.jar`,
    url: `https://repo1.maven.org/maven2/org/apache/pdfbox/pdfbox-app/${PDFBOX_VERSION}/pdfbox-app-${PDFBOX_VERSION}.jar`,
  },
  {
    name: "Tika",
    version: TIKA_VERSION,
    filename: `tika-app-${TIKA_VERSION}.jar`,
    url: `https://repo1.maven.org/maven2/org/apache/tika/tika-app/${TIKA_VERSION}/tika-app-${TIKA_VERSION}.jar`,
  },
];

export async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export function compareVersions(left, right) {
  const leftParts = left.split(".").map((value) => Number.parseInt(value, 10));
  const rightParts = right.split(".").map((value) => Number.parseInt(value, 10));
  const length = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < length; index += 1) {
    const leftValue = leftParts[index] ?? 0;
    const rightValue = rightParts[index] ?? 0;
    if (leftValue > rightValue) return 1;
    if (leftValue < rightValue) return -1;
  }

  return 0;
}

export async function checkCommand(command, args = ["--version"]) {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: ROOT,
      env: process.env,
      windowsHide: true,
    });
    return {
      available: true,
      output: (stdout || stderr).trim(),
    };
  } catch (error) {
    return {
      available: false,
      output: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function readNativeStatus() {
  const [python3, pdftotext, ocrmypdf, java, docker] = await Promise.all([
    checkCommand("python3", ["--version"]),
    checkCommand("pdftotext", ["-v"]),
    checkCommand("ocrmypdf", ["--version"]),
    checkCommand("java", ["-version"]),
    checkCommand("docker", ["--version"]),
  ]);

  const jars = Object.fromEntries(
    await Promise.all(
      JAR_DOWNLOADS.map(async (jar) => {
        const jarPath = path.join(TOOLS_DIR, jar.filename);
        return [jar.name.toLowerCase(), (await fileExists(jarPath)) ? jarPath : null];
      }),
    ),
  );

  return {
    nodeVersion: process.versions.node,
    nodeSupported: compareVersions(process.versions.node, MIN_NODE_VERSION) >= 0,
    pnpmVersion: process.env.npm_config_user_agent ?? "unknown",
    binaries: {
      python3,
      pdftotext,
      ocrmypdf,
      java,
      docker,
    },
    jars,
  };
}

export function isNativeReady(status) {
  return (
    status.nodeSupported &&
    status.binaries.python3.available &&
    status.binaries.pdftotext.available &&
    status.binaries.ocrmypdf.available &&
    status.binaries.java.available &&
    Boolean(status.jars.pdfbox) &&
    Boolean(status.jars.tika)
  );
}

export function printStatus(status) {
  const lines = [
    `Node.js: ${status.nodeVersion} (${status.nodeSupported ? "supported" : `need >= ${MIN_NODE_VERSION}`})`,
    `python3: ${status.binaries.python3.available ? "ready" : "missing"}`,
    `pdftotext: ${status.binaries.pdftotext.available ? "ready" : "missing"}`,
    `ocrmypdf: ${status.binaries.ocrmypdf.available ? "ready" : "missing"}`,
    `java: ${status.binaries.java.available ? "ready" : "missing"}`,
    `pdfbox jar: ${status.jars.pdfbox ?? "missing"}`,
    `tika jar: ${status.jars.tika ?? "missing"}`,
    `docker: ${status.binaries.docker.available ? "available" : "missing"}`,
  ];

  for (const line of lines) {
    console.log(line);
  }
}

export async function downloadFile(url, targetPath) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: ${response.status} ${response.statusText}`);
  }

  const tempPath = `${targetPath}.tmp`;
  const bytes = Buffer.from(await response.arrayBuffer());
  await ensureDir(path.dirname(targetPath));
  await fs.writeFile(tempPath, bytes);
  await fs.rename(tempPath, targetPath);
}
