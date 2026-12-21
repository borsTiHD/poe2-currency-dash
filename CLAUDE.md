# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The canonical project guide (stack, architecture, data flow, domain semantics, conventions) lives in `AGENTS.md` and is imported here. Keep `AGENTS.md` as the single source of truth and update it when architecture or conventions change.

@AGENTS.md

## Additional notes for Claude Code

- Tests: Vitest (`vitest.config.ts`), node environment, only `tests/**/*.test.ts` are picked up. Path aliases `~/`/`@/` map to `app/`, `~~/`/`@@/` map to the repo root; Nuxt auto-imports are not available in tests, so tested code must be importable via explicit paths. Tests are type-checked by `pnpm typecheck`: `tests/app/` (tests for `app/` code) in the app context, all other tests in the server context (configured in `nuxt.config.ts` via `typescript.tsConfig` / `nitro.typescript.tsConfig`).
  - All tests: `pnpm test`
  - Single file: `pnpm vitest run tests/app/rates.test.ts`
  - Single test by name: `pnpm vitest run tests/app/rates.test.ts -t "<test name>"`
  - Watch mode: `pnpm test:watch`
  - Coverage: `pnpm test:coverage` (HTML report in `coverage/index.html`; `.vue` files are not included)
- Database: after editing the Drizzle schemas (keep `server/database/sqlite/schema.ts` and `server/database/postgres/schema.ts` in sync), `pnpm db:generate` creates migrations for both dialects; `pnpm db:studio` opens Drizzle Studio (Postgres if `POE2_DATABASE_URL` is set, else SQLite).
  - Real alert delivery (posts to the webhooks of that file, only when asked): `TEST_ALERTS_CONFIG=.data/alerts.json pnpm test:alerts`, optional `TEST_ALERTS_CHANNELS`, `TEST_ALERTS_SAMPLES`, `TEST_ALERTS_LINK_BASE_URL`.
  - Real Postgres integration test: `TEST_POSTGRES_URL=postgres://poe2:poe2@localhost:5432/poe2 pnpm vitest run tests/postgresIntegration.test.ts` (resets that database).
- `docs/data-flow.md` has a longer description of the data flow; `.env.example` lists all supported `POE2_*` env variables.
- New UI strings must be added to both `i18n/locales/en.json` and `i18n/locales/de.json` (`tests/i18n.test.ts` checks the locales).
