import { fileURLToPath } from "node:url";

import { isNativeReady, printStatus, readNativeStatus } from "./lib/project-tools.mjs";

const __filename = fileURLToPath(import.meta.url);

async function main() {
  const status = await readNativeStatus();
  printStatus(status);

  if (isNativeReady(status)) {
    console.log("Native environment is ready.");
    return;
  }

  if (status.binaries.docker.available) {
    console.error("Native environment is incomplete. Docker is available as a fallback via docker compose up ats-resume-lab.");
  } else {
    console.error("Native environment is incomplete.");
  }
  process.exitCode = 1;
}

if (process.argv[1] === __filename) {
  await main();
}
