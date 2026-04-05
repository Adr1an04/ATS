import path from "node:path";

import { fileURLToPath } from "node:url";

import { generateSampleResumePdf } from "./generate-sample-resume.mjs";
import {
  JAR_DOWNLOADS,
  TOOLS_DIR,
  downloadFile,
  ensureDir,
  fileExists,
  isNativeReady,
  printStatus,
  readNativeStatus,
} from "./lib/project-tools.mjs";

const __filename = fileURLToPath(import.meta.url);
const args = new Set(process.argv.slice(2));
const force = args.has("--force");
const downloadOnly = args.has("--download-only");

async function main() {
  await ensureDir(TOOLS_DIR);

  for (const jar of JAR_DOWNLOADS) {
    const targetPath = path.join(TOOLS_DIR, jar.filename);
    const exists = await fileExists(targetPath);

    if (exists && !force) {
      console.log(`Keeping ${jar.name} ${jar.version}: ${targetPath}`);
      continue;
    }

    console.log(`Downloading ${jar.name} ${jar.version}...`);
    await downloadFile(jar.url, targetPath);
    console.log(`Saved ${targetPath}`);
  }

  const fixturePath = await generateSampleResumePdf(force);
  console.log(`Sample resume fixture ready: ${fixturePath}`);

  if (downloadOnly) {
    return;
  }

  const status = await readNativeStatus();
  printStatus(status);

  if (!isNativeReady(status)) {
    console.error("Native setup is not complete. Install the missing system dependencies, then rerun pnpm run setup.");
    process.exitCode = 1;
    return;
  }

  console.log("Native setup is ready.");
}

if (process.argv[1] === __filename) {
  await main();
}
