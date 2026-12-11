FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/domain/package.json packages/domain/package.json
COPY tests/e2e/package.json tests/e2e/package.json
RUN npm ci

COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages
COPY scripts scripts
COPY tests/e2e tests/e2e
COPY tests/smoke tests/smoke
RUN chown -R pwuser:pwuser /workspace/tests/e2e

USER pwuser
