FROM node:26.14.0-bookworm-slim AS dependencies
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/domain/package.json packages/domain/package.json
RUN npm ci

FROM dependencies AS builder
COPY tsconfig.base.json ./
COPY apps/web apps/web
COPY packages packages
RUN npm run build --workspace @in-cash-out/web

FROM node:26.14.0-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=dependencies /workspace/node_modules ./node_modules
COPY --from=builder /workspace/apps/web/.next ./apps/web/.next
COPY --from=builder /workspace/apps/web/public ./apps/web/public
COPY --from=builder /workspace/apps/web/package.json ./apps/web/package.json
COPY --from=builder /workspace/packages/contracts ./packages/contracts
COPY --from=builder /workspace/package.json ./package.json
USER node
EXPOSE 3000
CMD ["sh", "-c", "npm run validate:env --workspace @in-cash-out/contracts && exec node node_modules/next/dist/bin/next start apps/web --hostname 0.0.0.0 --port 3000"]
