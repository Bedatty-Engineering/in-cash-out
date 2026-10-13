FROM node:22.20.0-bookworm-slim AS dependencies
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/domain/package.json packages/domain/package.json
RUN npm ci

FROM dependencies AS tooling
COPY tsconfig.base.json ./
COPY apps apps
COPY packages packages
COPY scripts scripts
USER node

FROM tooling AS runtime
COPY apps/worker apps/worker
WORKDIR /workspace/apps/worker
EXPOSE 3001
CMD ["npm", "run", "start"]
