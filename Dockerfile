FROM node:26-bookworm AS build

WORKDIR /app
RUN npm install -g --allow-scripts=pnpm pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm exec nuxt prepare && pnpm build

FROM node:26-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV NUXT_DATABASE_PATH=/data/snapshots.sqlite
RUN mkdir -p /data && chown node:node /data
COPY --from=build /app/.output ./.output
COPY --from=build /app/config ./config
COPY --from=build /app/scripts/env-alias.mjs ./scripts/env-alias.mjs
COPY --from=build /app/server/database/sqlite/migrations ./server/database/sqlite/migrations
COPY --from=build /app/server/database/postgres/migrations ./server/database/postgres/migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || process.env.NITRO_PORT || 3000) + '/api/config').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "./scripts/env-alias.mjs", ".output/server/index.mjs"]
