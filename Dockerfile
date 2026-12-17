FROM node:22-bookworm AS build

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.29.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm exec nuxt prepare && pnpm build

FROM node:22-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV NUXT_DATABASE_PATH=/data/snapshots.sqlite
RUN corepack enable && corepack prepare pnpm@12.29.0 --activate && mkdir -p /data
COPY --from=build /app/.output ./.output
COPY --from=build /app/config ./config
COPY --from=build /app/server/database/migrations ./server/database/migrations
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
