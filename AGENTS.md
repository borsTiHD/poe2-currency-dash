# AGENTS.md

Project guide for AI agents working in this repository.

## Project
- Name: `poe2-currency-dash`
- Purpose: self-hosted Path of Exile 2 currency dashboard using poe.ninja economy data.
- Features: league/category selection, target currency, selected-currency comparison chart, stats, sortable table, local snapshot history, persisted UI settings.

## Stack
- Nuxt 4 + TypeScript + Vue 3
- Nuxt UI + Tailwind CSS 4
- TanStack Query (`@tanstack/vue-query`) for client data fetching/caching
- TanStack Table v8 (`@tanstack/vue-table`) for currency table
- Chart.js + `vue-chartjs` + `chartjs-plugin-zoom` for chart rendering/zoom
- Package manager: `pnpm` (use pnpm only)

## Commands
- `pnpm dev` - run dev server
- `pnpm db:export` / `pnpm db:import` - portable JSON export/import for migrating or transferring SQLite data into a fresh baseline database
- `pnpm build` - production build
- `pnpm lint` - ESLint
- `pnpm typecheck` - Nuxt/TS typecheck (can exit 0 with minimal output; trust exit code)
- `pnpm test` - Vitest; `pnpm test:coverage` - Vitest with V8 coverage (text summary + HTML report in `coverage/`, git-ignored; covers `app/`, `server/`, `shared/` `.ts` files, `.vue` files are not instrumented)

## CI/CD
- `.github/workflows/ci.yml`: branch pushes/PRs run lint, typecheck, tests, then a non-pushing Docker image build check.
- `.github/workflows/release.yml`: pushing a semver tag (`X.Y.Z` or `vX.Y.Z`) on the current default branch HEAD validates the tag, runs lint/typecheck/tests, bumps `package.json` and commits `chore(release): vX.Y.Z`, then builds/pushes the image to GHCR (`ghcr.io/<owner>/<repo>`, lowercase) with tags `latest`, `<major>`, `<major>.<minor>`, `<full version>`.
- `docker-compose.example.yml` is the documented deployment example (every env var with default and `[recommended]`/`[optional]` label); keep it in sync with `.env.example` when adding env vars. Local `docker-compose.yml` is git-ignored.
- Release jobs use `GITHUB_TOKEN` (`contents: write`, `packages: write`); version commits are not re-triggered by that token, so the same release workflow performs the image build after the bump.

## Architecture / Data Flow
- Client never calls poe.ninja directly; it only uses local `/api/*` endpoints.
- Exchange data providers (server-side only; client never calls upstream):
  - `poe.ninja` (default): `https://poe.ninja/poe2/api/economy/leagues`, `.../exchange/current/overview?league={league}&type={type}`; sparkline = ~7d percent-change.
  - `poe2scout`: `https://api.poe2scout.com/poe2/Leagues` (realm path is `poe2`), `.../Leagues/{league}/Currencies/ByCategory?category=&perPage=250&dataPoints=8&frequencyHours=24` (limits: perPage <= 250, dataPoints 7|8, frequencyHours 1..24); sparkline = 8 daily absolute prices converted to percent-change.
  - `server/utils/providers/` - `types.ts` (`ExchangeProvider`), `poeNinja.ts` (exchange overview + stash item overview for unique types), `poe2scout.ts` (currency category + unique category endpoints; maps PoE2 unique type names to poe2scout categories), `index.ts` (`getExchangeProvider()`, reads `NUXT_EXCHANGE_PROVIDER`, invalid -> poe.ninja + warning). Unique lines carry optional `baseType`, `listingCount`, `levelRequired`, `corrupted`, `variant` metadata into the shared `ExchangeLine`/`ResolvedLine`/`CurrencySeries` flow.
  - Upstream User-Agent comes from `resolveAppUserAgent()` (`server/utils/userAgent.ts`, `poe2-currency-dash/<appVersion>`); the trade client can override it via `NUXT_TRADE_USER_AGENT`.
  - `server/utils/upstreamFetch.ts` - shared per-host rate limiter (min 5000ms spacing), 429 `Retry-After` backoff, timeout, empty-body -> null.
- Server proxy/cache:
  - `server/api/leagues.get.ts` - leagues from the configured provider via `getLeagues()` in `server/utils/leagues.ts` (cached function, 6h SWR, `leagues:${provider}`); `isCurrent` is always merged from poe2scout `IsCurrent`.
  - League validation: `/api/exchange` and `/api/trade/search` call `assertKnownLeague()` (`server/utils/leagues.ts`) so user input never triggers upstream calls/cache entries for arbitrary leagues. Accepted: leagues in the cached provider list or configured `NUXT_SNAPSHOT_LEAGUES`; if the list is unavailable, leagues with stored snapshots (else 503).
  - `server/api/exchange.get.ts` - exchange overview proxy for currency-market and unique item categories (uniques use provider stash/unique endpoints and are normalized into the same line/core shape), cached 10min SWR (`exchange:${provider}:${league}:${type}`), validates `league`/`type`; on real upstream fetch it records a local snapshot (best-effort, no extra upstream call). Response carries `provider` and `sparklineWindowHours`.
  - `server/api/history.get.ts` - reads local snapshot history for league/type/ids; `ids` are required unless `metaOnly` (400 otherwise), capped at 100 and filtered in SQL (`readSnapshots(..., ids)` uses multi-path `json_extract`, so only requested ids + target are parsed); supports optional `since=<epoch ms>`, `metaOnly=1` (count/bounds only), and `resolution=raw|auto|<minutes>` (read-time OHLC aggregation via `server/utils/historyAggregate.ts`); `snapshotCount` is the total stored count for the pair and `resolutionMinutes` reports the effective aggregation bucket. Non-Currency snapshots include typical currency reference rates so `divine|exalted|chaos` targets work for all history.
- Snapshot history (shared, SQLite via Drizzle):
  - `server/utils/snapshotStore.ts` - snapshot read/write helpers on top of `server/utils/db.ts` (`.data/snapshots.sqlite` or `NUXT_DATABASE_PATH`). Interval bucket dedupe (`snapshotBucket`, default 60min, configurable via `NUXT_SNAPSHOT_INTERVAL_MINUTES`), time-based retention via `NUXT_SNAPSHOT_RETENTION_DAYS` (default 125 days per league/type); `readSnapshotMeta`/`readSnapshots(since)` for filtered reads.
  - `server/tasks/snapshot/exchange.ts` - snapshot task for configured leagues/types as backstop, using the configured provider; scheduled at runtime by `server/plugins/snapshotScheduler.ts` every `NUXT_SNAPSHOT_INTERVAL_MINUTES` (default 60). Records its latest run diagnostics (`server/utils/schedulerDiagnostics.ts`, SQLite `scheduler_diagnostics` table) for `/api/server-info`; failed queries go into `server/utils/schedulerRetryQueue.ts` (SQLite `scheduler_retry_queue`, deduped per task/league/query, retry delay respects rate-limit timeouts, max attempts + interval expiry; retries processed via task payload `{ retry: true }`).
  - Snapshots are also ingested from user-driven `/api/exchange` cache misses/revalidations, so active leagues gain history without extra upstream calls. Non-Currency snapshots include typical currency reference values (`divine`/`exalted`/`chaos`) derived from `core.primary` + `core.rates` via `shared/utils/typicalCurrencies.ts` (provider `core.rates` semantics: units of target currency per 1 primary).
  - Env config: `NUXT_SNAPSHOT_LEAGUES` (empty = current non-hardcore league), `NUXT_SNAPSHOT_TYPES` (default `Currency`), `NUXT_SNAPSHOT_INTERVAL_MINUTES` (default 60; also bucket size; mixed old/new cadences coexist), `NUXT_SNAPSHOT_RETENTION_DAYS` (default 125; older rows pruned per league/type). Keep product small to respect rate limits.
- GGG Trade integration (tracked crafting bases + free price check):
  - `server/utils/tradeConfig.ts` - tracked items JSON config (`NUXT_TRADE_ITEMS_CONFIG`, default `tracked-items.json` next to the SQLite DB; copied on first start from the tracked default template `config/tracked-items.json`, which is included in the Docker image; supports `baseType` and/or `name`) + env resolvers `NUXT_TRADE_ENABLED`, `NUXT_TRADE_SEARCH_ENABLED`, `NUXT_TRADE_ITEM_INTERVAL_MINUTES`, `NUXT_TRADE_USER_AGENT`.
  - `server/utils/tradeApi.ts` - GGG Trade website API Search+Fetch client, dynamic rate-limit header parsing, global queue/backoff, price estimation (median/min of sampled listings converted via latest Currency snapshot rates).
  - `server/utils/tradeRates.ts` / `server/utils/tradeBaseQuotes.ts` - reference currency context from latest `Currency` snapshot and `tracked_item_quotes` Drizzle table helpers.
  - `server/tasks/snapshot/trade-items.ts` + `server/plugins/tradeScheduler.ts` - task `snapshot:trade-items` runs shortly after startup then every `NUXT_TRADE_ITEM_INTERVAL_MINUTES`; stores quotes + `TrackedItems` snapshots; skips remaining profiles on rate limit; failed profiles use the same bounded retry queue; records latest run diagnostics for `/api/server-info`.
  - `server/utils/tradeItemsOverview.ts` + `/api/exchange?type=TrackedItems` - local category using quote table/config/snapshots (no upstream call); `server/api/trade/search.get.ts` - free search with 10min cache (bounded to 500 entries), 10s per-IP cooldown (`X-Forwarded-For` only trusted with `NUXT_TRUST_PROXY=true`, `server/utils/trustProxy.ts`), shared trade queue, typical-currency prices; `AppConfigResponse` exposes `tradeEnabled`/`tradeSearchEnabled`/`serverInfoEnabled`.
  - Frontend: `app/composables/useAppFeatures.ts` (config flags, hides TrackedItems category / search page form when disabled), `app/pages/item-search.vue` + `app/components/dashboard/TradeSearch.vue` (dedicated `/item-search` page linked from the app header alongside Market overview; free search UI with explicit shared-server-budget and estimate disclaimer, linked official trade result, league/search settings synced to URL query params for shareable links and auto-run on open; rate-limit errors still include a prefilled official trade URL fallback).
- Demo history (production-enabled unless `NUXT_DEMO_ENABLED=false`):
  - `app/composables/useDemoMode.ts` - shared client toggle (`localStorage` key `poe2-dashboard:demo-mode`); fetches `/api/config` (`demoEnabled`) before showing/enabling; when on, `useHistory` sends `demo=1` and query key includes demo/real.
  - `server/utils/demoDb.ts` - lazily creates/refreshes a separate SQLite file in the OS temp dir (`NUXT_DEMO_DATABASE_PATH`, default `poe2-currency-dash/snapshots-demo.sqlite`) with 120 days of hourly synthetic snapshots derived from the latest real `Currency` rates; `/api/history` checks/append/prunes on each demo request so data stays fresh, with an in-process promise guard.
  - `server/utils/demoConfig.ts` + `server/api/config.get.ts` - resolve/expose `demoEnabled`; disabled mode hides the toggle and rejects `demo=1` with 403 without creating the DB.
  - Demo mode never touches the real DB, `/api/exchange`, or the snapshot scheduler; UI toggle appears in `Controls.vue` and the detail page, and shows `Preparing demo data…` while the first demo query loads.

## Frontend Structure
- `app/pages/index.vue` - dashboard page wiring (opens currency detail via `/currency/:id?league&type&target&range`); `app/pages/item-search.vue` - dedicated GGG Trade item search page; `app/pages/server-info.vue` - server/scheduler config and diagnostics overview (linked in header + filter footer) backed by `server/api/server-info.get.ts`; `NUXT_SERVER_INFO_ENABLED=false` (`server/utils/serverInfoConfig.ts`) makes API and page return 404 (page via route middleware) and hides the header/footer links. Shows a compact uptime-style timeline per scheduler item (last runs as colored status bars with hover details/uptime %, capped at 24 entries in `scheduler_timeline`), latest run summary, retry queue, rate-limit/skip reasons and errors.
- `app/pages/currency/[id].vue` + `app/composables/useCurrencyDetail.ts` - currency detail route: editable comparison currency/range (URL query params `league`, `type`, `target`, `range`), pair rate cards, range change/volume and price chart.
- `app/composables/useDashboardSettings.ts` - persisted UI settings (`localStorage` key `poe2-dashboard:settings:v1`): `league`, `type`, `range` (`24h|3d|7d|30d|90d|all`), `logScale`, `invertRate`, and per-category maps `targetIdByType`, `selectedIdsByType`, `statCurrencyIdsByType`. Switching category restores that category's target/selection/cards; first visit auto-initializes sensible defaults (Currency IDs or first lines), and snapshot ranges fall back to `7d` if the category has no snapshot history.
- `app/composables/useCurrencyDashboard.ts` - main dashboard state, query wiring, derived series/stats, trade recommendation (`app/utils/tradeRecommendation.ts`), actions.
- `app/components/dashboard/TradeRecommendation.vue` - trend-based recommendation card: picks the selected currency with the strongest displayed range trend vs the target, shows from/to direction aligned with `invertRate`, sparkline and change, and a disclaimer. Uses 7d API sparkline or snapshot history via `seriesForRange`.
- `app/composables/usePoeApi.ts` - TanStack Query composables for `/api/leagues`, `/api/exchange`, `/api/history`.
- `app/composables/useCurrencyTable.ts` - TanStack Table model/sort/filter.
- `app/utils/rates.ts` - rate math, history/sparkline reconstruction, formatting.
- `app/components/dashboard/` - `Controls.vue`, `Stats.vue` (editable market cards: add via searchable multi-select, hide per card, click opens detail, no "Selected" card), `ChartSection.vue`, `CurrencyChart.client.vue` (line + min/max bands, OHLC tooltips, candlestick overlay), `CurrencyVolumeChart.client.vue` (stacked trade-volume bar chart), `CurrencyPicker.vue`, `CurrencyTable.vue` (row click opens detail), `Sparkline.vue`, `TradeSearch.vue` (on-demand GGG Trade price check card).
- `shared/types/poe.ts`, `shared/types/constants.ts` - shared API/domain types and constants.
- App version comes from `package.json` (`version`), is baked into `runtimeConfig.public.appVersion` in `nuxt.config.ts`, and is shown in the footer plus `/api/server-info` / `/server-info`.
- `i18n/locales/en.json`, `i18n/locales/de.json` + `@nuxtjs/i18n` (`strategy: no_prefix`, default `en`, cookie `poe2-dashboard:locale`): all frontend UI strings use `useI18n()`/`t()`; header language dropdown in `app/app.vue` shows flag + locale name and updates `<html lang>`/SEO.

## Domain / Display Semantics
- Base cross-rate: `price(coin, target) = primaryValue(coin) / primaryValue(target)`. Target options are grouped in the dropdown: **Typical currencies** (`Divine Orb`, `Exalted Orb`, `Chaos Orb`) first, then the selected category's items (typical IDs deduplicated from the category group). For non-Currency categories, typical targets come from `core.primary` + `core.rates` (`targetPrimaryValue = 1 / rate`), with static metadata from `shared/utils/typicalCurrencies.ts`; category lines take precedence when the category is `Currency`.
- poe.ninja sparkline `data[]` is percent-change, not absolute price. `buildSeriesWithTargetSparkline()` reconstructs absolute values from coin+target percent-change anchored to current `primaryValue`, then computes cross-rate.
- `invertRate` toggles display direction globally for selected currencies:
  - off: target currency per 1 selected currency (default)
  - on: selected currency units per 1 target currency
- Inversion is applied to chart values/axis/tooltip, stat values/sparklines, and table price/unit labels; for OHLC history points reciprocals are taken and high/low are swapped. Mini sparklines and the table change % are derived from the displayed series values for the selected range (`seriesForRange` in `app/utils/rates.ts`): 7d API sparkline for `7d`, snapshot history for the other ranges (first open to last close).
- Table has a Conversion column showing `1 <from> ↔ price <to>` with currency icons (hover tooltip shows names); it follows `invertRate` (off: 1 selected coin ↔ price target; on: 1 target ↔ price selected coin).
- Numbers are formatted with max 1 decimal (`formatRate`, `formatChartNumber`, `formatChange`).
- Snapshot ranges (`24h|3d|30d|90d`) always render the full selected window on the configured grid (`historyWindow` in `CurrencyChart.client.vue`, using `resolutionMinutes` when the API aggregated points, else `snapshotIntervalMinutes`); buckets without data are drawn as shaded "no data" bands (`spanGaps: false`), isolated points get a visible radius. Only `all` uses actual returned timestamps. `/api/history?resolution=auto` returns OHLC buckets: comparison charts show close lines with min/max bands, detail page offers a Line/Candles toggle. Snapshots also store provider `volumePrimaryValue` in the nullable `volumes` JSON column; `/api/history` returns a `volumes` map (bucket-averaged at aggregated resolutions) rendered as a second stacked bar chart (`CurrencyVolumeChart.client.vue`) in `ChartSection.vue` for ranges other than `7d`. Upstream APIs expose no historical volume beyond current `volumePrimaryValue`, so volume history accrues from new snapshots; categories/providers without volume data show a placeholder.
- Chart tooltips sort items by displayed value descending (`tooltip.itemSort`), matching the visual top-to-bottom order of the lines.
- Chart zoom via `chartjs-plugin-zoom` (`CurrencyChart.client.vue`): drag-to-zoom, Ctrl/⌘+wheel (platform-mapped modifier), pinch, Shift+drag pan, double-click or "Reset zoom" button to reset. Zoom state is emitted via `zoom-change` and reset on range/mode change; zoom is x-only with `limits.x` original bounds and `minRange: 2`.
- `EXTREME_VALUE_IDS` (e.g. mirror) remain selectable; selecting them only triggers a log-scale hint in the chart (no hide/show toggle); chart supports log scale.
- `QUICK_PICK_CURRENCY_IDS` defines quick-pick buttons; `DEFAULT_CURRENCY_IDS` defines initial selection (keep them distinct).

## Conventions / Gotchas
- Keep server-side poe.ninja proxy/caching/rate-limit behavior intact; do not add direct client poe.ninja calls.
- Pre-release cleanup: do not add compatibility layers for legacy data formats. Keep migration files append-only once a pre-release database exists—add new migrations with `pnpm db:generate` rather than squashing the baseline; legacy databases from before the cleanup use `pnpm db:export`/`pnpm db:import`.
- Follow existing Nuxt UI/Tailwind patterns and local code style; no comments/emojis unless requested.
- User reverted a previous "centralize card styling globally" refactor; do not reintroduce that structure.
- SQLite/ORM: use Drizzle ORM with Node `node:sqlite` (Drizzle 1.0 RC); do not reintroduce raw SQL or db0. Migrations in `server/database/migrations` are applied on startup and must stay append-only once local databases exist; use `pnpm db:generate` for future schema changes. Legacy databases from the earlier pre-cleanup migration chain require `db:export`/`db:import`. DB path is `NUXT_DATABASE_PATH` (absolute or relative to project root), fallback `.data/snapshots.sqlite`. The connection runs in WAL mode with `busy_timeout` (`server/utils/db.ts`); `node:sqlite` is synchronous, so avoid reading/parsing large JSON columns in request paths. Docker should persist that path via volume. The runtime image runs as the non-root `node` user (uid 1000, owns `/data`) with a `HEALTHCHECK` against `/api/config`; bind mounts must be writable by uid 1000.
- Server tests import handlers/tasks/utils directly: use `tests/helpers/nitro.ts` (`installNitroGlobals(runtime, query)` for `useRuntimeConfig`/`createError`/`defineEventHandler`/`defineCachedEventHandler`/`defineCachedFunction`/`defineTask`/`getQuery`, `useTempDatabase(prefix)` for an isolated SQLite file, `jsonResponse`, `settleWithTimers` for fake-timer request queues). Mock upstream access at module level (`vi.mock` of `server/utils/providers`, `upstreamFetch` or `tradeApi`, or `vi.stubGlobal('fetch')`); tests must never hit real external APIs. Pin time with `vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime` when interval/bucket boundaries matter.
- After changes, run `pnpm lint`, `pnpm typecheck`, and `pnpm test`.
