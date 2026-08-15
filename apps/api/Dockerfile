FROM node:24-alpine AS builder

WORKDIR /workspace
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile

COPY apps/api apps/api
COPY packages/shared packages/shared
RUN pnpm --filter @aios/shared build && pnpm --filter @aios/api build

FROM node:24-alpine AS runner

ENV NODE_ENV=production
WORKDIR /workspace
RUN corepack enable

COPY --from=builder --chown=node:node /workspace/package.json /workspace/pnpm-lock.yaml /workspace/pnpm-workspace.yaml ./
COPY --from=builder --chown=node:node /workspace/node_modules ./node_modules
COPY --from=builder --chown=node:node /workspace/apps/api ./apps/api
COPY --from=builder --chown=node:node /workspace/packages/shared ./packages/shared

USER node
EXPOSE 3001
CMD ["sh", "-c", "pnpm --filter @aios/api migration:run && node apps/api/dist/main.js"]
