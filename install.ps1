param(
  [switch]$Native
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Test-Command {
  param([string]$Name)
  return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

if ($Native) {
  Write-Host "Native Windows setup is best-effort. WSL or Docker is more reliable for OCR tooling." -ForegroundColor Yellow

  if (-not (Test-Command "node")) {
    throw "Node.js 20.9+ is required. Install it first, then rerun .\install.ps1 -Native"
  }

  if (-not (Test-Command "pnpm")) {
    if (Test-Command "corepack") {
      corepack enable
      corepack prepare pnpm@10.7.0 --activate
    } else {
      throw "pnpm is required. Install pnpm or enable Corepack, then rerun .\install.ps1 -Native"
    }
  }

  Push-Location $Root
  pnpm install
  node scripts/setup.mjs
  pnpm run doctor
  Pop-Location
  exit 0
}

if (-not (Test-Command "docker")) {
  throw "Docker Desktop is required on Windows for the supported path. Install it from https://docs.docker.com/desktop/setup/install/windows-install/"
}

Push-Location $Root
docker compose build ats-resume-lab
Pop-Location

Write-Host "Docker install complete." -ForegroundColor Green
Write-Host "Run: docker compose up ats-resume-lab"
