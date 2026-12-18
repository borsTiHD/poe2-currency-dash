# Configuration

All settings are optional `NUXT_*` environment variables. The complete list with defaults and short explanations lives in [`.env.example`](../.env.example) and [`docker-compose.example.yml`](../docker-compose.example.yml) (each variable marked `[recommended]` or `[optional]`). This page groups the most important ones.

## Core settings

| Variable | Default | Purpose |
|---|---|---|
| `NUXT_EXCHANGE_PROVIDER` | `poe.ninja` | Exchange data provider: `poe.ninja` or `poe2scout`, see [Data providers](data-providers.md). |
| `NUXT_DATABASE_PATH` | `.data/snapshots.sqlite` | SQLite database file (absolute or relative to the project root). |
| `NUXT_DATABASE_URL` | – | `postgres://…` switches to PostgreSQL, see [Deployment](deployment.md#postgresql-instead-of-sqlite). |
| `NUXT_SNAPSHOT_LEAGUES` | current non-hardcore league | Comma-separated leagues for the snapshot scheduler. |
| `NUXT_SNAPSHOT_TYPES` | `Currency` | Comma-separated categories for the snapshot scheduler; presets see below. |
| `NUXT_SNAPSHOT_INTERVAL_MINUTES` | `60` | Snapshot cadence and bucket size. |
| `NUXT_SNAPSHOT_RETENTION_DAYS` | `125` | Snapshots older than this are pruned per league/category. |
| `NUXT_TRADE_ENABLED` | `true` | GGG Trade integration (tracked items + item search), see [Trade integration](trade.md). |
| `NUXT_TRADE_SEARCH_ENABLED` | `true` | Free item search page. |
| `NUXT_TRADE_ITEMS_CONFIG` | `tracked-items.json` next to the database | Tracked items config file. |
| `NUXT_TRADE_ITEM_INTERVAL_MINUTES` | `120` | Tracked items scheduler interval. |
| `NUXT_TRADE_PRICE_SAMPLE_SIZE` | `20` | Cheapest listings used for a price estimate (1–50). |
| `NUXT_TRADE_PRICE_METHOD` | `trimmed` | `trimmed` (interquartile mean), `median` or `min`. |
| `NUXT_TRADE_USER_AGENT` | `poe2-currency-dash/<version>` | User-Agent for GGG Trade requests. |
| `NUXT_ALERTS_ENABLED` | `true` | Price alerts from the alerts config, see [Price alerts](alerts.md). |
| `NUXT_ALERTS_CONFIG` | `alerts.json` next to the database | Alert rules and webhook channels (keep private). |
| `NUXT_DEMO_ENABLED` | `true` | Shows the client-side **Demo history** switch. |
| `NUXT_SERVER_INFO_ENABLED` | `true` | Server info page and `/api/server-info`. |
| `NUXT_METRICS_ENABLED` | `false` | Prometheus metrics at `/metrics`, see [Deployment](deployment.md#prometheus-metrics). |
| `NUXT_METRICS_TOKEN` | – | Optional bearer token required by `/metrics`. |
| `NUXT_TRUST_PROXY` | `false` | `true` (1 hop) or hop count behind reverse proxies, see [Deployment](deployment.md#public-deployments). |
| `NUXT_SECURITY_FRAME_ANCESTORS` | `self` | CSP `frame-ancestors` (`none`, `*` or origins). |
| `NUXT_SERVER_LOG_LEVEL` | `warn` | Server log verbosity, see below. |

### Snapshot category presets

`NUXT_SNAPSHOT_TYPES` accepts presets alongside single categories, e.g. `preset:market,Breach`. Duplicates are removed; unknown entries are skipped with one warning; if nothing valid remains, `Currency` is used.

| Preset | Categories |
|---|---|
| `preset:basic` | Currency |
| `preset:market` | Currency, Fragments, Runes, Essences, SoulCores |
| `preset:all-market` | All currency-market categories |
| `preset:uniques` | All unique item categories |
| `preset:all` | All market and unique categories |

Every league × category is one provider request per snapshot run. Requests to the same provider host are spaced by `NUXT_UPSTREAM_MIN_INTERVAL_MS` (default 5 s), so e.g. 2 leagues × `preset:all` (≈ 23 categories) take almost 4 minutes per run. The server info page shows this budget (requests per run, estimated run time vs. interval, the user request budget) and warns when a run needs more than half of, or longer than, the snapshot interval.

## Limits

All limits are resolved in `server/utils/limits.ts`; the defaults are the values below. Invalid or too small values are ignored with a warning in the server log.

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
| `NUXT_ALERTS_MAX_RULES` | `100` | Max enabled rules read from the alerts config; further rules are skipped with a warning. |
| `NUXT_ALERTS_NOTIFY_TIMEOUT_MS` | `10000` | Timeout of a single alert webhook request (min 1000); failed deliveries are retried once. |

Not configurable on purpose: input validation caps (`/api/history` max 100 ids and 200 characters per parameter, league names max 100 characters), the poe2scout API parameters (`perPage` 250, 8 data points) and the internal memory bounds of the per-client limiters.

## Server logging

Server-side logs go to stdout (the `pnpm dev` terminal or `docker logs`). Quiet by default; control verbosity with `NUXT_SERVER_LOG_LEVEL`:

- `silent` – no app logs
- `error` – errors only
- `warn` – warnings and errors (default)
- `info` – plus scheduler lifecycle/catch-up and run/retry summaries
- `debug` – plus API requests, cache miss/revalidation hints, upstream/provider fetches with status/duration, per-item details, and trade API request/rate-limit logs
