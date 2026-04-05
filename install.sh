#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIN_NODE_VERSION="20.9.0"

need_cmd() {
  command -v "$1" >/dev/null 2>&1
}

node_supported() {
  if ! need_cmd node; then
    return 1
  fi

  node -e "const current = process.versions.node.split('.').map(Number); const minimum = '${MIN_NODE_VERSION}'.split('.').map(Number); for (let i = 0; i < Math.max(current.length, minimum.length); i += 1) { const left = current[i] ?? 0; const right = minimum[i] ?? 0; if (left > right) process.exit(0); if (left < right) process.exit(1); } process.exit(0);"
}

ensure_supported_node() {
  if node_supported; then
    return 0
  fi

  echo "Node.js ${MIN_NODE_VERSION}+ is required. Native install did not provide a supported version." >&2
  echo "Use Docker instead: docker compose up ats-resume-lab" >&2
  exit 1
}

install_with_brew() {
  brew install node python poppler ocrmypdf openjdk
}

install_with_apt() {
  sudo apt-get update
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs python3 poppler-utils ocrmypdf default-jre-headless curl
}

install_with_dnf() {
  curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
  sudo dnf install -y nodejs python3 poppler-utils ocrmypdf java-21-openjdk-headless curl
}

install_with_pacman() {
  sudo pacman -Sy --noconfirm nodejs python poppler ocrmypdf jre-openjdk curl
}

echo "==> Installing native dependencies"

case "$(uname -s)" in
  Darwin)
    if ! need_cmd brew; then
      echo "Homebrew is required on macOS. Install it first from https://brew.sh" >&2
      exit 1
    fi
    install_with_brew
    ;;
  Linux)
    if need_cmd brew; then
      install_with_brew
    elif need_cmd apt-get; then
      install_with_apt
    elif need_cmd dnf; then
      install_with_dnf
    elif need_cmd pacman; then
      install_with_pacman
    else
      echo "Unsupported Linux package manager. Use Docker instead: docker compose up ats-resume-lab" >&2
      exit 1
    fi
    ;;
  *)
    echo "install.sh supports macOS and Linux. On Windows, use install.ps1 or Docker." >&2
    exit 1
    ;;
esac

if need_cmd corepack; then
  corepack enable
  corepack prepare pnpm@10.7.0 --activate
elif ! need_cmd pnpm; then
  npm install -g pnpm@10.7.0
fi

ensure_supported_node

cd "$ROOT_DIR"

echo "==> Installing JavaScript dependencies"
pnpm install

echo "==> Downloading parser jars and generating test fixture"
node scripts/setup.mjs

echo "==> Checking local readiness"
pnpm run doctor

echo "==> Native install complete"
echo "Run: pnpm dev"
