import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GENERATED_FIXTURE_DIR, ROOT } from "./lib/project-tools.mjs";

const __filename = fileURLToPath(import.meta.url);

const TARGETS = [
  ".dist",
  ".next",
  ".tmp-test",
  "__pycache__",
  "playwright-report",
  "test-results",
  "tsconfig.tsbuildinfo",
  GENERATED_FIXTURE_DIR,
];

async function removeTarget(target) {
  const resolved = path.isAbsolute(target) ? target : path.join(ROOT, target);
  await fs.rm(resolved, { recursive: true, force: true });
  console.log(`Removed ${resolved}`);
}

async function main() {
  for (const target of TARGETS) {
    await removeTarget(target);
  }
}

if (process.argv[1] === __filename) {
  await main();
}
