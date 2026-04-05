# ATS Resume Lab

Local Next.js app plus Python parser harness for testing how a resume PDF survives ATS-style extraction and how well it matches a pasted job description.

## What this repo includes

- a local web UI for uploading a resume PDF and pasting a job description
- a Python extraction/scoring CLI in [`ats_resume_tester.py`](./ats_resume_tester.py)
- four extraction paths: `pdftotext`, PDFBox, Tika, and `ocrmypdf + pdftotext`
- native setup scripts for macOS and Linux
- a Docker path that works across macOS, Linux, and Windows
- Playwright coverage using a generated sample resume fixture instead of a personal PDF

## Recommended quick start

### macOS / Linux native

```bash
./install.sh
pnpm dev
```

### Windows

Use Docker Desktop and run:

```powershell
.\install.ps1
docker compose up ats-resume-lab
```

### Docker on any OS

```bash
docker compose build ats-resume-lab
docker compose up ats-resume-lab
```

Then open [http://localhost:3000](http://localhost:3000).

## Native requirements

This project needs:

- Node.js `20.9+`
- `pnpm 10.7+`
- `python3`
- `pdftotext`
- `ocrmypdf`
- `java`

Repo-local jars are downloaded into `tools/` by `pnpm run setup`:

- `pdfbox-app-3.0.7.jar`
- `tika-app-3.3.0.jar`

## Native setup commands

```bash
pnpm install
pnpm run setup
pnpm run doctor
pnpm dev
```

## Useful scripts

- `pnpm run setup`: downloads PDFBox and Tika jars, generates the sample test resume, and validates the local toolchain
- `pnpm run doctor`: prints the current native readiness state
- `pnpm run clean`: removes generated build/test artifacts without touching `.local/`
- `pnpm run fixture:resume`: generates the sample resume PDF used by tests
- `pnpm test`: generates the fixture and runs Playwright
- `pnpm run docker:build`: builds the Docker image
- `pnpm run docker:dev`: runs the app in Docker on port `3000`

## Repo layout

- [`src/app`](./src/app): Next.js app router entrypoints
- [`src/components`](./src/components): UI components
- [`src/lib`](./src/lib): ATS/job-matching logic and resume breakdown helpers
- [`scripts`](./scripts): setup, doctor, clean, and fixture generation scripts
- [`tests/e2e`](./tests/e2e): Playwright tests
- [`tools`](./tools): downloaded parser jars

## Notes

- `.local/` stores uploaded PDFs and run outputs. `pnpm run clean` does not remove it.
- If you want to wipe local analysis history too, remove `.local/` manually.
- The Docker path is the most reliable option on Windows.
