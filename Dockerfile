FROM node:22-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
  bash \
  ca-certificates \
  curl \
  default-jre-headless \
  ocrmypdf \
  poppler-utils \
  python3 \
  python3-pip \
  && rm -rf /var/lib/apt/lists/*

ENV PNPM_HOME=/pnpm
ENV PNPM_STORE_DIR=/pnpm/store
ENV PATH=$PNPM_HOME:$PATH

RUN corepack enable

WORKDIR /workspace

CMD ["bash", "-lc", "pnpm install && node scripts/setup.mjs --download-only && pnpm dev --hostname 0.0.0.0 --port 3000"]
