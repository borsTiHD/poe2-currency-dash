# PoE2 Currency Dashboard

Self-hosted Nuxt dashboard that visualizes Path of Exile 2 currency exchange rates from the [poe.ninja](https://poe.ninja) economy API.

## Features

- League selector (loaded dynamically from the poe.ninja leagues endpoint)
- Target-currency selector: all prices are shown as a cross-rate against the selected target; non-Currency categories can be compared against Divine/Exalted/Chaos or their own category items
- Typical-currency quick picks (Divine / Exalted / Chaos / Vaal / Annul / Mirror) plus a searchable multi-select for any currency in the current category
- Category (`type`) selector for non-currency markets (Fragments, Essences, Runes, Uncut Gems, etc.) plus unique item categories (Weapons, Armours, Accessories, Flasks, Charms, Jewels, Relics, Tablets) with base-type, listing count and 7-day sparkline data
- 7-day price chart from the provider sparkline (real API data)
- Interactive chart zoom: drag a range, Ctrl/⌘+scroll, pinch, Shift+drag to pan, double-click or button to reset
- Optional local snapshot history (24h/3d/30d/90d/all) collected from live requests + a Nitro scheduled task
- Adaptive OHLC aggregation for long snapshot ranges: min/max bands on comparison charts and a Line/Candles toggle on the detail page
- Second trade-volume chart for snapshot ranges, backed by volume values stored in local snapshots (bucket averages; upstream APIs only expose current volume, not volume history)
- Tracked crafting items from the GGG Trade API via an editable JSON config (auto-created, persistent in the Docker data volume) and a dedicated Item search page with server-side caching/rate limiting
- Log-scale toggle for extreme-value items (Mirror of Kalandra etc.)
- English/German i18n via `@nuxtjs/i18n` with a header language dropdown (flag + locale name), persisted via cookie and reflected in `<html lang>`
- Server-side proxy + caching + rate-limit protection (client never calls poe.ninja directly)
- Nuxt UI + Tailwind styling, TanStack Query for client server-state
- App version managed in `package.json` and exposed via `runtimeConfig.public.appVersion` in the footer and Server info page
- Bounded scheduler retry queue for failed exchange/trade snapshot queries: respects rate-limit retry timeouts, dedupes per query, expires at the end of the configured interval (next regular run covers it), and surfaces pending retries plus failure details in Server info diagnostics
- Compact Uptime-style scheduler timeline on Server info: per category/tracked profile, the last 24 scheduler intervals render as colored status bars (final result per interval: successful, retry pending, failed or no check) with hover details for every attempt in that interval (time, status, points/duration, retry attempts, error), uptime percentage and the last successful fetch
- Trend-based trade recommendation card that ranks the selected currencies by rate movement in the active range and follows the current display/invert direction (historical signal only, not financial advice)

## Setup

```bash
pnpm install
pnpm dev
```

Build / preview:

```bash
pnpm build
pnpm preview
```

Quality checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage   # optional: coverage report (text + HTML in coverage/)
```

## Project structure

```text
app/
  pages/index.vue                 # Dashboard UI
  components/dashboard/           # Chart + table
  composables/usePoeApi.ts        # TanStack Query hooks (client -> /api/* only)
  plugins/vue-query.ts            # Vue Query client (staleTime/gcTime/retry)
  utils/rates.ts                  # Cross-rate math + formatting
server/
  api/leagues.get.ts              # GET /api/leagues (cached proxy)
  api/exchange.get.ts             # GET /api/exchange?league=&type= (cached proxy)
  api/history.get.ts              # GET /api/history?league=&type=&target=&ids= (local snapshots, optional OHLC aggregation)
  tasks/snapshot/exchange.ts      # Snapshot task: collects snapshots
  plugins/snapshotScheduler.ts    # Runtime scheduler for the snapshot task
  utils/upstreamFetch.ts          # Rate-limited upstream fetch (per-host spacing, 429 backoff)
  utils/serverLog.ts              # Env-controlled server logger (NUXT_SERVER_LOG_LEVEL)
  utils/providers/                # Exchange providers (poe.ninja default, poe2scout) + current-league flag
  database/sqlite/                # Drizzle SQLite schema + migrations (default database)
  database/postgres/              # Drizzle PostgreSQL schema + migrations (NUXT_DATABASE_URL)
  utils/db.ts                     # Drizzle DB client + schema migration runner
  utils/snapshotStore.ts          # Snapshot read/write helpers
  utils/historyAggregate.ts       # Time-bucket OHLC aggregation for history responses
shared/types/poe.ts               # Shared API/domain types
shared/types/constants.ts         # Types, defaults, cache TTLs
i18n/locales/                     # en.json / de.json translation messages
tests/                            # Vitest unit tests (rates, history aggregation, snapshots, trade, i18n)
vitest.config.ts                  # Vitest config + Nuxt alias setup
```

## Endpoints

### Upstream providers (server-side only)

See **Credits & Interfaces** below for the complete endpoint list across poe.ninja, poe2scout and the GGG Trade website API.

### App server routes (used by the frontend)

- `GET /api/leagues`
  - Proxies league list.
  - Cached 6 hours (`defineCachedEventHandler`, SWR).
- `GET /api/exchange?league=<name>&type=<type>`
  - Proxies the exchange overview for currency-market types and the stash item overview for unique item types (`UniqueWeapons`, `UniqueArmours`, `UniqueAccessories`, `UniqueFlasks`, `UniqueCharms`, `UniqueJewels`, `UniqueSanctumRelics`, `UniqueTablets`, `PrecursorTablets`), normalizing both to the same line/core shape.
  - Cached 10 minutes per `league+type` (`defineCachedEventHandler`, SWR).
  - Validates `type` against the supported PoE2 types.
- `GET /api/config`
  - Returns public feature flags: `demoEnabled`, `tradeEnabled`, `tradeSearchEnabled`.
- `GET /api/server-info` (404 when `NUXT_SERVER_INFO_ENABLED=false`)
  - Returns the active provider, snapshot scheduler settings (interval/retention/leagues/types), feature flags, tracked-items config path/refresh interval, configured tracked-item profiles, the latest scheduler diagnostics (`diagnostics.exchange` / `diagnostics.trade`: per-run status, duration, per-category/profile successes/failures, errors, rate-limit and skip reasons), and pending retry queue entries (`diagnostics.retryQueue.exchange` / `diagnostics.retryQueue.trade`). Powers the **Server info** page (`/server-info`, linked in the header and filter footer) so users can inspect what the schedulers track, what succeeded or failed on their last run, and what is waiting for a retry.
- `GET /api/trade/search?league=<name>&baseType=<base>&name=<optional>&rarity=<normal|magic|rare|unique|any>&minItemLevel=<n>&minQuality=<n>`
  - On-demand GGG Trade price estimate (average of the middle 50% of the 20 cheapest listings by default, configurable via `NUXT_TRADE_PRICE_SAMPLE_SIZE`/`NUXT_TRADE_PRICE_METHOD`, converted to Divine/Exalted/Chaos) with a 10s per-client cooldown, 10-minute query cache and a clear UI disclaimer that it uses the shared server-side trade budget.
  - Returns typical-currency prices, listing/sample counts, timestamp, and an official trade URL; disabled via `NUXT_TRADE_ENABLED=false` or `NUXT_TRADE_SEARCH_ENABLED=false`.
- `GET /api/history?league=<name>&type=<type>&target=<id>&ids=a,b,c&resolution=auto`
  - Reads locally collected snapshots and returns cross-rate points in the requested target currency.
  - Optional `resolution=raw|auto|<minutes>` aggregates points into time buckets (`o`/`h`/`l` plus close `v`); `auto` uses raw points up to 3.5 days, 4h up to 45 days, daily up to 400 days, weekly beyond that.
  - Non-Currency categories can use `target=divine|exalted|chaos`: every snapshot stores the typical currency reference rates alongside the category items, so those targets work for all collected history.
  - Returns `snapshotCount`, `snapshotIntervalMinutes`, and the effective `resolutionMinutes` (`null` for raw points), plus a `volumes` map of trade-volume series per id (raw or averaged per resolution bucket; empty when no volume snapshots exist); the UI uses these to enable/disable ranges and render price/volume charts.
  - `type=TrackedItems` returns the latest prices stored by the tracked-items scheduler task for the configured items (normalized into the same core/line shape, including listing counts and 7-day sparkline from tracked-item snapshots).

## Exchange data provider

Exchange rates can come from either of two providers; the app normalizes both to the same
cross-rate model (`primaryValue` per currency in the provider's reference currency):

| Provider | `NUXT_EXCHANGE_PROVIDER` | Sparkline | Notes |
|---|---|---|---|
| [poe.ninja](https://poe.ninja) (default) | `poe.ninja` | ~7 days, percent-change per point | documented rate limit (~12 req / 5 min); currency markets use `/exchange/current/overview`, uniques use `/stash/current/item/overview` |
| [poe2scout](https://poe2scout.com/) | `poe2scout` | 8 daily points (7 days), absolute prices | no documented rate limit; currency markets use `/Currencies/ByCategory`, uniques use `/Uniques/ByCategory`; non-default categories also fetch the currency reference category |

- Provider code lives in `server/utils/providers/` behind a small `ExchangeProvider` interface; all
  upstream calls go through the per-host rate limiter in `server/utils/upstreamFetch.ts`.
- An unknown value falls back to `poe.ninja` with a server-side warning.
- The **current league** flag is always resolved from poe2scout (`IsCurrent`) and merged into
  `/api/leagues`, so the dashboard preselects the current league regardless of provider. A saved
  league is kept until the provider no longer serves it.
- `NUXT_SNAPSHOT_LEAGUES` empty makes the snapshot task target the current (non-hardcore) league.

## Tracked items & GGG Trade price check

The GGG Trade integration is optional (`NUXT_TRADE_ENABLED`, default `true`). It uses the Trade website API `https://www.pathofexile.com/api/trade2` via server-side Search + Fetch requests with dynamic `X-Rate-Limit-*` header parsing, `Retry-After` backoff, a global request queue and a descriptive User-Agent (`NUXT_TRADE_USER_AGENT`). Note that this Trade API is the website API, not a documented public developer platform API; keep usage conservative.

### Tracked items config

`server/plugins/tradeScheduler.ts` ensures the JSON config exists on startup and runs the Nitro task `snapshot:trade-items` initially shortly after boot and then every `NUXT_TRADE_ITEM_INTERVAL_MINUTES` minutes (default 120). The default template is tracked in the repository/build at `config/tracked-items.json` (copied into the Docker runtime image). On first start it is copied to the runtime config path if that file does not exist yet; the runtime path defaults to `tracked-items.json` next to `NUXT_DATABASE_PATH` — in the Docker image that is `/data/tracked-items.json`, so it persists with the existing `/data` volume. Override with `NUXT_TRADE_ITEMS_CONFIG`.

Default bundled config:

```json
{
  "description": "Tracked Path of Exile 2 items for the GGG trade price task. Edit this file; changes apply on the next scheduler run. A profile needs baseType and/or name.",
  "items": [
    {
      "id": "heavy-belt-normal-ilvl82",
      "label": "Heavy Belt (Normal, ilvl 82+)",
      "baseType": "Heavy Belt",
      "rarity": "normal",
      "minItemLevel": 82,
      "maxItemLevel": null,
      "minQuality": 0,
      "corrupted": false,
      "onlineOnly": true,
      "enabled": true
    }
  ]
}
```

Supported profile fields: `id` (stable unique key), `label`, `baseType` and/or `name` (at least one), `rarity` (`normal|magic|rare|unique|any`), `minItemLevel`/`maxItemLevel`, `minQuality`, `corrupted`, `onlineOnly`, `enabled`. With `baseType` alone the default rarity is `normal`; with `name` it is `unique` unless specified. This means tracked profiles are not limited to crafting bases — unique items or other trade-searchable items can be configured too. The task stores latest quotes in `tracked_item_quotes` and appends snapshots under type `TrackedItems` (including Divine/Exalted/Chaos reference values); `type=TrackedItems` appears as the **Tracked Items** category in the dashboard when trade is enabled. If a trade request is rate-limited, the remaining profiles in that run are skipped and the last stored values remain visible.

### Free price check

The dedicated **Item search** page (`/item-search`, linked in the header alongside **Market overview**) calls `GET /api/trade/search`. The browser never calls GGG directly: the server performs the search/fetch through the shared trade limiter (so GGG counts the server IP, not the individual browser), caches results for 10 minutes, allows one live search per client every 10 seconds, and returns an interquartile-mean estimate (plus median/min) in Divine/Exalted/Chaos plus counts and a link to GGG Trade. The UI clearly explains this and that estimates are not guaranteed.

Search inputs and league are synced to the URL query (`league`, `baseType`, `name`, `rarity`, `minItemLevel`, `minQuality`), so links are shareable and opening a link with search criteria runs the search automatically. Even when the API is rate-limited or busy, the server returns a pre-filled official `tradeUrl` (the compressed trade2 query URL) so the UI can offer **Open on GGG Trade** immediately. While typing/searching, `shared/utils/trackedItemMatch.ts` compares the criteria against the configured tracked-items profiles (`GET /api/tracked-items`) and shows exact/possible matches with a direct **View history** link to the tracked-item detail page.

## Caching & rate-limit strategy

poe.ninja limit: **~12 requests / 5 minutes**. This is treated as the main constraint.

1. **Client never calls poe.ninja**. All requests go to Nuxt server routes (`/api/*`).
2. **Server response cache** (`defineCachedEventHandler`):
   - leagues: `maxAge = 6h` (`NUXT_CACHE_LEAGUES_MINUTES`), SWR, key `leagues`
   - exchange: `maxAge = 10min` (`NUXT_CACHE_EXCHANGE_MINUTES`), SWR, key `exchange:${provider}:${league}:${type}`
3. **Server-side upstream rate limiter** (`server/utils/upstreamFetch.ts`):
   - minimum spacing of 5s between upstream requests per host (process-local priority queue)
   - scheduler reservation: requests of the snapshot task always get the next free slot; user-triggered fetches (cache misses/revalidations) may use at most `NUXT_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` requests per host in any 5-minute window (default 8, `0` = scheduler only) and wait at most `NUXT_UPSTREAM_INTERACTIVE_MAX_WAIT_SECONDS` (default 30) for a slot, otherwise the API answers 503 (SWR-cached responses keep serving the stale value)
   - on HTTP 429: host-wide cooldown (respects `Retry-After` when present, otherwise exponential backoff), max 3 retries
   - all values are configurable, see [Limits](#limits)
4. **Client-side dedupe/caching** (TanStack Query):
   - `staleTime = 5 min`, `gcTime = 30 min`
   - `refetchOnWindowFocus/reconnect = false`
   - retry disabled for 4xx (including 429), limited retries otherwise
   - query keys: `['leagues']`, `['exchange', league, type]`, `['history', league, type, target, ids]`
5. **Snapshots are conservative**: real `/api/exchange` upstream fetches (cache miss/SWR revalidate) record an interval-bucketed snapshot without extra poe.ninja calls. The scheduled task is only a backstop for configured pairs:
   - `NUXT_SNAPSHOT_LEAGUES="Standard,Hardcore"`
   - `NUXT_SNAPSHOT_TYPES="Currency,Fragments"`
   - `NUXT_SNAPSHOT_INTERVAL_MINUTES=60` (default 60; e.g. `30` for half-hourly)
   - `NUXT_SNAPSHOT_RETENTION_DAYS=125` (default 125 days per league+type; e.g. `90`)
   - Keep `leagues * types` small (<= 2 per run is safe at hourly cadence).

## Limits

All limits are optional env variables (resolved in `server/utils/limits.ts`); the defaults are the values below. Invalid or too small values are ignored with a warning in the server log. `.env.example` and `docker-compose.example.yml` list them with short explanations.

| Variable | Default | What it controls |
|---|---|---|
| `NUXT_UPSTREAM_MIN_INTERVAL_MS` | `5000` | Minimum gap between two requests to the same exchange provider host (poe.ninja / poe2scout). |
| `NUXT_UPSTREAM_TIMEOUT_MS` | `15000` | Timeout of a single provider request (min 1000). |
| `NUXT_UPSTREAM_MAX_RETRIES` | `3` | Retries after HTTP 429 (0–10). Every 429 pauses the whole host (`Retry-After`, else 5/10/20/30s). |
| `NUXT_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` | `8` | Provider requests per host that user traffic (cache misses of `/api/exchange`, `/api/leagues`) may cause per window. The rest is reserved for the snapshot scheduler, which always gets the next free slot. `0` = only the scheduler calls the provider. |
| `NUXT_UPSTREAM_INTERACTIVE_WINDOW_MINUTES` | `5` | Window for the limit above (poe.ninja documents ~12 requests / 5 minutes). |
| `NUXT_UPSTREAM_INTERACTIVE_MAX_WAIT_SECONDS` | `30` | How long a user-triggered provider request may wait for a slot before the API answers 503. |
| `NUXT_CACHE_EXCHANGE_MINUTES` | `10` | Freshness of cached `/api/exchange` responses per league+category. Higher = fewer provider requests, older live prices. |
| `NUXT_CACHE_LEAGUES_MINUTES` | `360` | Freshness of the cached league list. |
| `NUXT_HISTORY_RATE_LIMIT_PER_MINUTE` | `120` | `/api/history` requests per client IP and minute (429 + `Retry-After` above it). |
| `NUXT_TRADE_REQUEST_SPACING_MS` | `750` | Minimum gap between two GGG Trade requests (in addition to GGG's `X-Rate-Limit-*` headers). |
| `NUXT_TRADE_REQUEST_TIMEOUT_MS` | `15000` | Timeout of a single GGG Trade request (min 1000). |
| `NUXT_TRADE_SEARCH_COOLDOWN_SECONDS` | `10` | Wait time per client between two uncached free item searches (`0` = no per-client cooldown). |
| `NUXT_TRADE_SEARCH_MAX_CONCURRENT` | `2` | Uncached free item searches running at the same time, server-wide. |
| `NUXT_TRADE_SEARCH_MAX_PER_MINUTE` | `5` | Uncached free item searches per minute, server-wide (keeps the GGG budget free for tracked items). |
| `NUXT_TRADE_SEARCH_CACHE_MINUTES` | `10` | How long a free search result is reused for identical searches. |
| `NUXT_TRADE_SEARCH_EMPTY_CACHE_MINUTES` | `2` | How long a "no listings found" result is reused. |
| `NUXT_TRADE_SEARCH_CACHE_MAX_ENTRIES` | `500` | Max cached free search results in memory (oldest dropped first). |
| `NUXT_SCHEDULER_RETRY_MAX_ATTEMPTS` | `4` | Attempts per failed scheduler query and interval, including the first failure. |
| `NUXT_SCHEDULER_RETRY_BASE_DELAY_SECONDS` | `15` | First retry delay; doubles with every attempt. |
| `NUXT_SCHEDULER_RETRY_RATE_LIMIT_DELAY_SECONDS` | `60` | Minimum retry delay after a 429 without `Retry-After`. |
| `NUXT_SCHEDULER_RETRY_MAX_DELAY_SECONDS` | `300` | Upper bound for computed retry delays. Retries never run past the current scheduler interval. |
| `NUXT_SCHEDULER_RETRY_POLL_SECONDS` | `15` | How often both schedulers check for due retries (min 5). |

Not configurable on purpose: input validation caps (`/api/history` max 100 ids and 200 characters per parameter, league names max 100 characters), the poe2scout API parameters (`perPage` 250, 8 data points) and the internal memory bounds of the per-client limiters.

## Server logging

Server-side logs go to stdout (the `pnpm dev` terminal or `docker logs`). Quiet by default; control verbosity with `NUXT_SERVER_LOG_LEVEL`:

- `silent` – no app logs
- `error` – errors only
- `warn` – warnings and errors (default)
- `info` – plus scheduler lifecycle/catch-up and run/retry summaries
- `debug` – plus API requests, cache miss/revalidation hints, upstream/provider fetches with status/duration, per-item details, and trade API request/rate-limit logs

## 7-day limitation & snapshot history

The poe.ninja exchange overview exposes a sparkline for roughly **7 days** (`sparkline.data[]` + `totalChange`). It does **not** provide arbitrary historical ranges.

To support longer ranges, the app collects its own history:

- Snapshots are stored via Drizzle ORM (`server/utils/db.ts`) in the built-in SQLite database at `NUXT_DATABASE_PATH` or `.data/snapshots.sqlite`, or in PostgreSQL when `NUXT_DATABASE_URL=postgres://…` is set (see [Docker / PostgreSQL](#postgresql-instead-of-sqlite)).
- Database schema migrations live in `server/database/sqlite/migrations` and `server/database/postgres/migrations` and are applied automatically on startup (`pnpm db:migrate` remains available for manual runs). New schema changes are appended with `pnpm db:generate` instead of replacing existing migration files, so databases created from the current pre-release baseline migrate forward automatically. Legacy databases from the earlier pre-cleanup migration chain must be moved with `pnpm db:export`/`pnpm db:import`.
- Real `/api/exchange` upstream fetches record interval-bucketed snapshots; the Nitro task `snapshot:exchange` is scheduled at runtime every `NUXT_SNAPSHOT_INTERVAL_MINUTES` minutes (default 60, see `server/plugins/snapshotScheduler.ts`). Non-Currency snapshots also include the Divine/Exalted/Chaos reference rates (`core.rates`) so category items can be converted historically.
- Failed scheduler queries (exchange categories and tracked trade profiles) are kept in a bounded, deduplicated retry queue (`scheduler_retry_queue`). Retry delays respect provider `Retry-After`/rate-limit timeouts (`TradeRateLimitError.retryAfterMs`, upstream 429 headers) and otherwise use exponential backoff; a query is retried at most a few times before its configured interval ends. Entries expire at the interval deadline and are not accumulated forever—the next regular scheduler run tries the configured queries again. Pending retries and failed attempts are shown in the Server info diagnostics.
- Changing `NUXT_SNAPSHOT_INTERVAL_MINUTES` does not delete existing rows: old and new cadences coexist (for example 30-min history followed by hourly snapshots). Fixed-range charts use the effective resolution grid (raw snapshot interval or aggregated OHLC bucket); "All collected" uses the actual returned timestamps.
- `rates` stores raw `primaryValue` per currency id (reference-unit agnostic for cross-rates); `volumes` stores each line's `volumePrimaryValue` from the provider (poe.ninja exchange categories; null for categories/providers without volume data) so historical volume accrues over time. Rows older than `NUXT_SNAPSHOT_RETENTION_DAYS` (default 125 days, e.g. 90) are pruned per league/type on new snapshot writes. Retention is time-based, so it stays independent of the snapshot interval.
- `/api/history` converts stored rates to the requested target at read time. `ids` is required (max 100) unless `metaOnly=1`; only the requested ids and the target are read from the database. It also supports optional `since=<epoch ms>` (only snapshots in the window), `metaOnly=1` (count/bounds only, no rate rows), and `resolution=auto|raw|<minutes>` (read-time OHLC aggregation; stored rows stay raw).
- Long ranges are aggregated server-side into OHLC buckets. Comparison charts draw close lines with min/max bands and OHLC tooltips; the detail page can switch between Line and Candles.
- The UI labels ranges transparently: **"7 days (API sparkline)"** vs **snapshot-based** ranges (enabled only when snapshots exist).

### Demo history

The dashboard and detail page expose a **Demo history** switch (available in dev and production; hide it via `NUXT_DEMO_ENABLED=false`). The synthetic history is generated entirely in the browser, so it causes no server load and no extra requests.

- 120 days of hourly synthetic points per requested currency, anchored to the current prices of the loaded exchange data, so the newest point matches the live price.
- The random seed is kept per browser session (`sessionStorage`), the switch state in `localStorage` (`poe2-dashboard:demo-mode`).
- Live exchange data and all scheduled snapshot writes stay real; only the history shown in that browser is synthetic.

### Static demo (GitHub Pages)

A server-less demo SPA can be built from a committed fixture of real prices; history is generated in the browser on every visit.

- `pnpm demo:fixture --url http://localhost:3000` refreshes the fixture in `app/demo/fixture/` from a running instance (`--league`, `--types` optional). Commit the result.
- `pnpm generate:demo` builds the SPA into `.output/public` (set `NUXT_APP_BASE_URL=/<repo>/` for project pages, optional `NUXT_PUBLIC_REPOSITORY_URL` for the banner link); `pnpm dev:demo` runs the demo mode locally.
- `.github/workflows/pages.yml` deploys it on pushes to `main` or manually. Enable it once under **Settings → Pages → Build and deployment → Source: GitHub Actions**.
- Item search, tracked items and the server info page work with pseudo values (the "Open on GGG Trade" link still opens the real search); the demo never calls poe.ninja or the GGG trade API.

## Cross-rate calculation

`primaryValue` from poe.ninja is the value of 1 unit of an item in the endpoint's reference/primary denomination (same reference for all lines in a response). To display a price in a chosen target currency:

```text
price(coin in target) = primaryValue(coin) / primaryValue(target)
```

This also works when values are < 1 because both sides share the same reference unit; the ratio cancels the unit out. The same formula is used for sparkline points and snapshot history points (`app/utils/rates.ts`, `server/utils/snapshotStore.ts`).

## CI/CD & container releases

- **CI** (`.github/workflows/ci.yml`): runs on branch pushes and pull requests. Lint, typecheck and tests must pass before the Docker image build check (`push: false`) runs.
- **Release** (`.github/workflows/release.yml`): triggered by pushing a semantic-version tag (`X.Y.Z` or `vX.Y.Z`, e.g. `1.0.0`) on the current commit of the repository's default branch (`main`). The workflow validates the tag and default-branch HEAD, runs lint/typecheck/tests, bumps `package.json` to the tag version and commits it to the default branch (`chore(release): vX.Y.Z`), then builds and publishes the Docker image from that version commit and finally creates a GitHub release for the tag with auto-generated release notes and the `docker pull` command (an existing release for the tag is left untouched on reruns). If the default branch advances before the bump job starts, the release fails instead of rewriting history; create the tag on the current commit.
- **Published image** (GitHub Container Registry): `ghcr.io/borstihd/poe2-currency-dash` with tags `latest`, `1`, `1.0`, `1.0.0` for release `1.0.0` (the `v` prefix on a tag is stripped for image tags).
- The release workflow uses the built-in `GITHUB_TOKEN`, so the repository must allow workflow write access for `contents` (version commit push) and `packages` (GHCR push), and `contents` also covers creating the GitHub release; on GitHub this corresponds to workflow permissions `contents: write` and `packages: write`. The version commit created with `GITHUB_TOKEN` does not trigger another workflow run; the release workflow itself builds the image after committing.
- Example release:

```bash
git checkout main
git pull --ff-only
git tag 1.0.0
git push origin 1.0.0
```

`pnpm version` is not required: the tag defines the version, and the release workflow updates `package.json` plus the app version baked into the build. Existing semver tags are not moved; a rerun of a release workflow is allowed when the default branch HEAD is the matching version bump commit for that tag.

## Database export & import (server transfer)

Snapshot databases can be moved between servers, into a clean current-schema database, or from SQLite to PostgreSQL with the standalone export/import scripts:

```bash
# Export any old or current SQLite database to portable JSON
pnpm db:export --db .data/snapshots-old.sqlite --out .data/snapshots-export.json

# Import into a fresh database (or an already current-schema database for idempotent upserts)
pnpm db:import --in .data/snapshots-export.json --db .data/snapshots.sqlite

# Or import into PostgreSQL (empty database or one already managed by this app)
pnpm db:import --in .data/snapshots-export.json --url postgres://poe2:secret@localhost:5432/poe2
```

- Source/target: `--db <sqlite-path>` or `--url <postgres-url>`; without either, `NUXT_DATABASE_URL` is used if set, else `NUXT_DATABASE_PATH` or `.data/snapshots.sqlite`. Export writes `.data/snapshots-export.json` and import reads it when omitted.
- The exporter reads snapshots (including databases from before the `volumes` column existed) and `tracked_item_quotes` (falling back to the legacy `tracked_base_quotes` table). Obsolete `TrackedBases` snapshot rows are skipped with a warning because the current app only uses `TrackedItems`.
- The importer validates the export, initializes a new database with the current Drizzle migrations, and upserts rows in a transaction. It refuses to import into non-empty databases with an old/incompatible migration history; import into a new file instead, then point the server or Docker volume at it.
- The JSON export contains only database data (snapshots, volumes, tracked item quotes). Copy your `tracked-items.json` config separately when moving to another server.

## Docker / persistent database

The quickest start is the documented example [`docker-compose.example.yml`](docker-compose.example.yml). It lists every environment variable with its default and marks each one as `[recommended]` or `[optional]`; none is strictly required:

```bash
cp docker-compose.example.yml docker-compose.yml   # adjust values; docker-compose.yml is git-ignored
docker compose up -d
```

Minimal setup: mount a persistent volume and set `NUXT_DATABASE_PATH` to a file inside it, for example:

```yaml
services:
  dashboard:
    image: ghcr.io/borstihd/poe2-currency-dash:latest
    ports:
      - "3000:3000"
    environment:
      NUXT_DATABASE_PATH: /data/snapshots.sqlite
      NUXT_SNAPSHOT_LEAGUES: Standard
      NUXT_SNAPSHOT_TYPES: Currency
      NUXT_SNAPSHOT_INTERVAL_MINUTES: 60
      NUXT_SNAPSHOT_RETENTION_DAYS: 90
      NUXT_TRADE_ITEMS_CONFIG: /data/tracked-items.json
    volumes:
      - snapshot-data:/data

volumes:
  snapshot-data:
```

The image runs as the non-root `node` user (uid/gid 1000) and declares a `HEALTHCHECK` against `/api/config`. Named volumes inherit the correct ownership automatically. For a bind mount (e.g. `./data:/data`), make the host directory writable for uid 1000 (`sudo chown -R 1000:1000 ./data`); the same applies to volumes created by older images that ran as root.

For public deployments:

- Set `NUXT_TRUST_PROXY=true` when running behind a reverse proxy that appends the client IP to `X-Forwarded-For` (otherwise all users share the trade search cooldown and history rate limit of the proxy IP). With several proxies in a chain (e.g. CDN + nginx) set the number of proxies instead, e.g. `2`. Only the entries added by those proxies are used, so clients cannot spoof their IP with their own header. Leave it `false` when the app is exposed directly.
- Scheduled snapshots keep a reserved share of the exchange provider budget: user-triggered upstream fetches are capped by `NUXT_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` (default 8 per 5 minutes per host) and queue behind scheduler requests. Lower it (or set `0` for scheduler-only upstream access) if heavy public traffic still delays snapshots; configure the categories that matter in `NUXT_SNAPSHOT_TYPES`.
- Free trade searches are limited per client (one uncached search per 10s) and server-wide (2 in parallel, 5 per minute), so the shared GGG budget stays available for tracked items. `/api/history` allows 120 requests per minute per client. All of these limits can be tuned, see [Limits](#limits).
- Every response carries basic security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, CSP `frame-ancestors`). Framing is limited to the same origin by default; set `NUXT_SECURITY_FRAME_ANCESTORS` (`none`, `*`, or origins like `self https://home.example.com`) to embed the dashboard elsewhere.
- Set `NUXT_SERVER_INFO_ENABLED=false` to hide the Server info page and `/api/server-info` (config paths, scheduler errors); both return 404 and the links are hidden. When enabled, scheduler error texts are redacted (URL credentials, secret-like values, query strings) and shortened.

### PostgreSQL instead of SQLite

SQLite is the default and needs no setup. To use PostgreSQL instead, set one variable:

```yaml
environment:
  NUXT_DATABASE_URL: postgres://poe2:secret@postgres:5432/poe2   # append ?sslmode=require for TLS
```

Tables are created and migrated automatically on start; leave the variable empty to go back to SQLite. [`docker-compose.postgres.example.yml`](docker-compose.postgres.example.yml) is a ready-to-use setup with a `postgres:17` service, healthcheck and volumes:

```bash
cp docker-compose.postgres.example.yml docker-compose.yml
echo "POSTGRES_PASSWORD=<a long random password>" > .env   # URL-safe characters only
docker compose up -d
```

**Switching an existing SQLite deployment:** keep the `/data` volume, add the postgres service and `NUXT_DATABASE_URL`, and set `NUXT_DATABASE_IMPORT_SQLITE: "true"`. On the next start the dashboard copies the SQLite history (`NUXT_DATABASE_PATH`, default `/data/snapshots.sqlite`) into PostgreSQL in one transaction, records the import in the database so later starts skip it, keeps PostgreSQL rows that already exist, and leaves the SQLite file untouched as a backup. Without the variable it only logs a hint when such a file has data (`"false"` silences it). If the import fails, the app does not start, so nothing is half-migrated. Alternatively use `pnpm db:export` / `pnpm db:import --url …` from a checkout (see above). Keep the `/data` volume: it also stores `tracked-items.json`. Run only one dashboard instance per database, because every instance runs its own snapshot scheduler.

The app uses Node's built-in `node:sqlite` with Drizzle ORM; no native SQLite build step is required. Use a Node 22.5+ runtime image (the included Dockerfile uses Node 26).

## Notes

- "Standard" / inactive leagues may return HTTP 200 with empty lines; the UI shows an explicit empty-state message.
- Mirror-like items can distort linear charts; use the log-scale toggle or hide extreme values.
- Non-currency categories are separate `type` endpoints and are fetched on demand (one cached request per league+type).

## Credits & Interfaces

### Data sources & credits

- **poe.ninja** ([poe.ninja](https://poe.ninja), [API docs](https://poe.ninja/docs/api)) – Path of Exile 2 economy data: leagues, exchange overviews for currency-market categories, and stash-item overviews for unique items. Rate-limit aware, cached server-side, with conditional request/backoff handling.
- **poe2scout** ([poe2scout.com](https://poe2scout.com/), [API](https://api.poe2scout.com/swagger/index.html)) – League list/current-league flags, optional currency-market provider, unique item prices, and historical price logs for 7-day sparkline reconstruction.
- **Grinding Gear Games** – [Path of Exile 2](https://www.pathofexile.com/poe2) and the official [Trade website](https://www.pathofexile.com/trade2/search/poe2). The tracked-items scheduler and item search use the Trade website API read-only for price estimates. This project is not affiliated with or endorsed by Grinding Gear Games.
- **Open-source stack** – [Nuxt](https://nuxt.com/), [Vue](https://vuejs.org/), [Nuxt UI](https://ui.nuxt.com/), [Tailwind CSS](https://tailwindcss.com/), [TanStack Vue Query](https://tanstack.com/query), [TanStack Table](https://tanstack.com/table), [Chart.js](https://www.chartjs.org/), [vue-chartjs](https://vue-chartjs.org/), [chartjs-plugin-zoom](https://github.com/chartjs/chartjs-plugin-zoom), [Drizzle ORM](https://orm.drizzle.team/) with Node.js `node:sqlite`, [@nuxtjs/i18n](https://i18n.nuxtjs.org/), [Lucide](https://lucide.dev/) / [Iconify](https://iconify.design/), [pnpm](https://pnpm.io/), [Vitest](https://vitest.dev/), and Docker.

### External interfaces used by the server

All upstream requests are made server-side through the rate-limited/backoff-aware fetchers; the browser never calls these APIs directly. The only direct GGG request from the browser happens when a user opens an official Trade link.

**poe.ninja PoE2 Economy API** (`https://poe.ninja/poe2/api/economy`)

- `GET /leagues`
- `GET /exchange/current/overview?league={league}&type={type}` – currency-market categories: `Currency`, `Fragments`, `Abyss`, `UncutGems`, `LineageSupportGems`, `Essences`, `SoulCores`, `Idols`, `Runes`, `Ritual`, `Expedition`, `Delirium`, `Breach`, `Verisium`
- `GET /stash/current/item/overview?league={league}&type={type}` – unique categories: `UniqueWeapons`, `UniqueArmours`, `UniqueAccessories`, `UniqueFlasks`, `UniqueCharms`, `UniqueJewels`, `UniqueSanctumRelics`, `UniqueTablets`, `PrecursorTablets`

**poe2scout API** (`https://api.poe2scout.com`)

- `GET /poe2/Leagues` – leagues and `IsCurrent` flags (also used to merge the current-league flag when poe.ninja is the exchange provider)
- `GET /poe2/Leagues/{league}/Currencies/ByCategory?category={category}&perPage=250&page={page}&dataPoints=8&frequencyHours=24`
- `GET /poe2/Leagues/{league}/Uniques/ByCategory?Category={category}&perPage=250&page={page}&dataPoints=8&frequencyHours=24`
- PoE2 scout category mappings: currency-market types map to their API ids; unique types map `UniqueWeapons → weapon`, `UniqueArmours → armour`, `UniqueAccessories → accessory`, `UniqueFlasks/UniqueCharms → flask`, `UniqueJewels → jewel`, `UniqueSanctumRelics → sanctum`, `UniqueTablets/PrecursorTablets → map`. Non-default categories fetch the `currency` category once to derive Divine/Exalted/Chaos reference rates.

**GGG Trade website API** (`https://www.pathofexile.com/api/trade2`)

- `POST /search/poe2/{league}` – Search request (query filters such as `type`, `name`, `rarity`, `ilvl`, `quality`, `corrupted`, status, sorted by price ascending)
- `GET /fetch/{listingIds}?query={searchId}&realm=poe2` – Fetch sampled listings and prices for up to 10 listing ids
- Browser Trade URLs generated for users:
  - `https://www.pathofexile.com/trade2/search/poe2/{league}/{searchId}` (after a successful search)
  - `https://www.pathofexile.com/trade2/search/poe2/{league}/{gzipBase64UrlQuery}` (pre-built fallback when rate-limited/busy)
- Note: this Trade website API is not a documented public developer-platform API and has no stability guarantee; requests use a shared queue, dynamic `X-Rate-Limit-*` header parsing, `Retry-After` cooldowns and a descriptive `User-Agent`.

### App HTTP endpoints

- `GET /api/config` – public feature flags: `demoEnabled`, `tradeEnabled`, `tradeSearchEnabled`
- `GET /api/server-info` – active provider, snapshot scheduler settings (interval, retention, leagues, types), feature flags, tracked-items config path/interval, configured profiles, latest scheduler run diagnostics and pending retry queue entries
- `GET /api/leagues` – league list (cached 6h SWR)
- `GET /api/exchange?league={league}&type={type}` – normalized exchange/unique overview (cached 10min SWR). `type=TrackedItems` is served locally from stored tracked-item quotes/snapshots and the tracked-items config; other types use the configured provider
- `GET /api/history?league={league}&type={type}&target={target}&ids={ids}&since={epochMs}&metaOnly=1&resolution=raw|auto|{minutes}` – local snapshot history with read-time OHLC/volume aggregation; supports tracked items and typical-currency targets
- `GET /api/tracked-items` – list of active tracked-item profiles from `tracked-items.json` (empty when trade integration is disabled)
- `GET /api/trade/search?league={league}&baseType={baseType}&name={name}&rarity={normal|magic|rare|unique|any}&minItemLevel={n}&maxItemLevel={n}&minQuality={n}&corrupted={true|false}` – cached/queued GGG Trade price estimate (interquartile mean plus median/min in Divine/Exalted/Chaos, listing/sample counts, official `tradeUrl`; rate-limit errors still return a pre-built `tradeUrl` fallback)

### Internal server interfaces

- `ExchangeProvider` (`server/utils/providers/types.ts`, implemented by `server/utils/providers/poeNinja.ts` and `server/utils/providers/poe2scout.ts`)
  - `name: 'poe.ninja' | 'poe2scout'`
  - `fetchLeagues(): Promise<PoeLeague[]>`
  - `fetchExchange(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse>`
- Storage/config interfaces:
  - Database tables via Drizzle (SQLite or PostgreSQL): `snapshots (league, type, t, rates, volumes)` and `tracked_item_quotes (league, profile_id, updated_at, price, listing_count, sample_count, total_matches)`
  - Tracked-item config: `tracked-items.json` (default bundled template at `config/tracked-items.json`, runtime copy next to `NUXT_DATABASE_PATH` / `/data/tracked-items.json` in Docker)
