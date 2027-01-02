# Configuration

All settings are optional `POE2_*` environment variables. The complete list with defaults and short explanations lives in [`.env.example`](../.env.example) and [`docker-compose.example.yml`](../docker-compose.example.yml) (each variable marked `[recommended]` or `[optional]`). This page groups the most important ones.

Older `NUXT_*` names (e.g. `NUXT_DATABASE_PATH`) keep working; if both are set, the `POE2_*` variable wins. The Docker image maps `POE2_*` on start (`scripts/env-alias.mjs`); when running the built server yourself, start it with `node --import ./scripts/env-alias.mjs .output/server/index.mjs` (or use the `NUXT_*` names). `pnpm dev`, `pnpm build`, `pnpm preview` and the `db:*` scripts load the mapping automatically.

## Core settings

| Variable | Default | Purpose |
|---|---|---|
| `POE2_EXCHANGE_PROVIDER` | `poe.ninja` | Exchange data provider: `poe.ninja` or `poe2scout`, see [Data providers](data-providers.md). |
| `POE2_CONTACT` | empty | Strongly recommended: how the data providers and GGG can reach you, see [Contact](#contact). |
| `POE2_DATABASE_PATH` | `.data/snapshots.sqlite` | SQLite database file (absolute or relative to the project root). |
| `POE2_DATABASE_URL` | – | `postgres://…` switches to PostgreSQL, see [Deployment](deployment.md#postgresql-instead-of-sqlite). |
| `POE2_SNAPSHOT_LEAGUES` | current non-hardcore league | Comma-separated leagues for the snapshot scheduler. |
| `POE2_SNAPSHOT_TYPES` | `Currency` | Comma-separated categories for the snapshot scheduler; presets see below. |
| `POE2_SNAPSHOT_INTERVAL_MINUTES` | `60` | Snapshot cadence and bucket size. |
| `POE2_SNAPSHOT_RETENTION_DAYS` | `125` | Snapshots older than this are pruned per league/category. |
| `POE2_TRADE_ENABLED` | `true` | GGG Trade requests of the server for the tracked items, see [Trade integration](trade.md). |
| `POE2_TRADE_ITEMS_CONFIG` | `tracked-items.json` next to the database | Tracked items config file. |
| `POE2_TRADE_ITEM_INTERVAL_MINUTES` | `120` | Tracked items scheduler interval. |
| `POE2_TRADE_PRICE_SAMPLE_SIZE` | `20` | Cheapest listings used for a price estimate (1–50). |
| `POE2_TRADE_PRICE_METHOD` | `trimmed` | `trimmed` (interquartile mean), `median` or `min`. |
| `POE2_TRADE_MIN_LISTING_AGE_SECONDS` | `30` | Listings indexed more recently are ignored for price estimates (`0` = off). |
| `POE2_ALERTS_ENABLED` | `true` | Price alerts from the alerts config, see [Price alerts](alerts.md). |
| `POE2_ALERTS_CONFIG` | `alerts.json` next to the database | Alert rules and webhook channels (keep private). |
| `POE2_ALERTS_LINK_BASE_URL` | empty | Public URL of the dashboard (incl. base path); alert messages then link to the item's detail page. |
| `POE2_GGG_EXCHANGE_ENABLED` | `true` | Hourly pair data from the public GGG Currency Exchange for the recorded leagues, see [Data providers](data-providers.md#ggg-currency-exchange). |
| `POE2_GGG_EXCHANGE_PAIRS` | `reference` | Stored pairs: `reference` (traded pairs with Divine/Exalted/Chaos), `traded` (all traded pairs) or `all` (also pairs with only open orders). |
| `POE2_GGG_EXCHANGE_BACKFILL` | `true` | On the first run, load the recorded league's history from its start (bounded by the retention). |
| `POE2_GGG_EXCHANGE_PRICES` | `true` | Calculate current prices and snapshots of the recorded exchange categories from the stored GGG hours (only with `POE2_EXCHANGE_PROVIDER=poe.ninja`), see [Data providers](data-providers.md#prices-from-ggg-data). `false` = all prices from the provider. |
| `POE2_GGG_EXCHANGE_FILL_SNAPSHOTS` | `true` | Fill missing snapshots with prices calculated from the stored GGG hours (only with `POE2_EXCHANGE_PROVIDER=poe.ninja`), see [Database](database.md#filling-missing-snapshots). Snapshots of the provider are never changed; `false` also removes the calculated ones. |
| `POE2_SERVER_INFO_ENABLED` | `true` | Server info page and `/api/server-info`. |
| `POE2_SERVER_INFO_ACCESS` | `public` | `admin` = only for signed-in admins, see [Login](authentication.md). |
| `POE2_UPDATE_CHECK_ENABLED` | `true` | The server info compares the running version with the latest release on GitHub, see [Deployment](deployment.md#updates). `false` = GitHub is never asked. |
| `POE2_ADMIN_PASSWORD` | empty | Login for the admin area without OIDC, only for private use, see [Login](authentication.md#admin-password). |
| `POE2_ADMIN_SESSION_HOURS` | `168` | Hours until the admin password is needed again. |
| `POE2_OIDC_*` | empty | Optional login with an OIDC provider for the admin area and the server info, see [Login](authentication.md#settings). |
| `POE2_METRICS_ENABLED` | `false` | Prometheus metrics at `/metrics`, see [Deployment](deployment.md#prometheus-metrics). |
| `POE2_METRICS_TOKEN` | – | Optional bearer token required by `/metrics`. |
| `POE2_TRUST_PROXY` | `false` | `true` (1 hop) or hop count behind reverse proxies, see [Deployment](deployment.md#public-deployments). |
| `POE2_SECURITY_FRAME_ANCESTORS` | `self` | CSP `frame-ancestors` (`none`, `*` or origins). |
| `POE2_SERVER_LOG_LEVEL` | `warn` | Server log verbosity, see below. |

### Contact

Every request to poe.ninja, poe2scout and GGG carries the same User-Agent, so the operators of these services can see which app is calling:

```
poe2-currency-dash/<version> (self-hosted dashboard; +https://github.com/borsTiHD/poe2-currency-dash; contact: you@example.com)
```

`POE2_CONTACT` adds the last part: a mail address, a URL or a name (e.g. on Discord). It is strongly recommended, because the services can then write to you about a problem instead of blocking your server. Up to 100 plain ASCII characters without parentheses or backslashes; anything else is not sent.

- Without a valid contact the app works normally, but logs a warning on start and shows a notice on the server info page.
- The contact is only sent to these services. It is not part of alert webhooks, API responses, metrics or logs.
- `POE2_TRADE_USER_AGENT` from older versions no longer has an effect; move the contact from it to `POE2_CONTACT`.
- The `POE2_TRADE_SEARCH_*` variables from older versions no longer have an effect: the price check opens the search on GGG Trade instead of asking GGG through the server.

### Snapshot category presets

`POE2_SNAPSHOT_TYPES` accepts presets alongside single categories, e.g. `preset:market,Breach`. Duplicates are removed; unknown entries are skipped with one warning; if nothing valid remains, `Currency` is used.

| Preset | Categories |
|---|---|
| `preset:basic` | Currency |
| `preset:market` | Currency, Fragments, Runes, Essences, SoulCores |
| `preset:all-market` | All currency-market categories |
| `preset:uniques` | All unique item categories |
| `preset:all` | All market and unique categories |

Every league × category is one provider request per snapshot run, except for exchange categories [calculated from GGG data](data-providers.md#prices-from-ggg-data): those only need one request per day for names and icons. Requests to the same provider host are spaced by `POE2_UPSTREAM_MIN_INTERVAL_MS` (default 5 s), so e.g. 2 leagues × `preset:all` (24 categories) take about 4 minutes per run without GGG prices, and 1.5 minutes with them (9 unique categories). The server info page shows this budget (requests per run, estimated run time vs. interval, the user request budget) and warns when a run needs more than half of, or longer than, the snapshot interval.

## Limits

All limits are resolved in `server/utils/limits.ts`; the defaults are the values below. Invalid or too small values are ignored with a warning in the server log.

| Variable | Default | What it controls |
|---|---|---|
| `POE2_UPSTREAM_MIN_INTERVAL_MS` | `5000` | Minimum gap between two requests to the same exchange provider host (poe.ninja / poe2scout). |
| `POE2_UPSTREAM_TIMEOUT_MS` | `15000` | Timeout of a single provider request (min 1000). |
| `POE2_UPSTREAM_MAX_RETRIES` | `3` | Retries after HTTP 429 (0–10). Every 429 pauses the whole host (`Retry-After`, else 5/10/20/30s). |
| `POE2_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` | `8` | Provider requests per host that user traffic (cache misses of `/api/exchange`) may cause per window. The rest is reserved for the snapshot scheduler, which always gets the next free slot. `0` = only the scheduler calls the provider. |
| `POE2_UPSTREAM_INTERACTIVE_WINDOW_MINUTES` | `5` | Window for the limit above (poe.ninja documents ~12 requests / 5 minutes). |
| `POE2_UPSTREAM_INTERACTIVE_MAX_WAIT_SECONDS` | `30` | How long a user-triggered provider request may wait for a slot before the API answers 503. |
| `POE2_CACHE_EXCHANGE_MINUTES` | `10` | Freshness of cached `/api/exchange` responses per league+category. Responses older than one hour (or this value, if it is longer) are refreshed before the answer and only shown when the provider fails. Higher = fewer provider requests, older live prices. |
| `POE2_CACHE_LEAGUES_MINUTES` | `360` | Freshness of the cached league list. |
| `POE2_HISTORY_RATE_LIMIT_PER_MINUTE` | `120` | Requests for stored data (history, market, movers, GGG exchange) per client IP and minute (429 + `Retry-After` above it). Large history requests count as several: one more per 25,000 stored values (snapshots × items), unless the answer is cached. |
| `POE2_TRADE_REQUEST_SPACING_MS` | `750` | Minimum gap between two GGG Trade requests (in addition to GGG's `X-Rate-Limit-*` headers). |
| `POE2_TRADE_REQUEST_TIMEOUT_MS` | `15000` | Timeout of a single GGG Trade request (min 1000). |
| `POE2_TRADE_MAX_TRACKED_ITEMS` | `30` | Active tracked items allowed in the [admin area](trade.md#editing-in-the-admin-area). With default settings an item costs up to 4 GGG requests per league and run. A longer list written by hand keeps working. |
| `POE2_SCHEDULER_RETRY_MAX_ATTEMPTS` | `4` | Attempts per failed scheduler query and interval, including the first failure. |
| `POE2_SCHEDULER_RETRY_BASE_DELAY_SECONDS` | `15` | First retry delay; doubles with every attempt. |
| `POE2_SCHEDULER_RETRY_RATE_LIMIT_DELAY_SECONDS` | `60` | Minimum retry delay after a 429 without `Retry-After`. |
| `POE2_SCHEDULER_RETRY_MAX_DELAY_SECONDS` | `300` | Upper bound for computed retry delays. Retries never run past the current scheduler interval. |
| `POE2_SCHEDULER_RETRY_POLL_SECONDS` | `15` | How often both schedulers check for due retries (min 5). |
| `POE2_ALERTS_MAX_RULES` | `100` | Max enabled rules read from the alerts config; further rules are skipped with a warning. Also the limit of the [admin area](alerts.md#editing-in-the-admin-area). |
| `POE2_ALERTS_NOTIFY_TIMEOUT_MS` | `10000` | Timeout of a single alert webhook request (min 1000); failed deliveries are retried once. |
| `POE2_GGG_EXCHANGE_MAX_HOURS_PER_RUN` | `24` | GGG Currency Exchange hours stored per run (1–500). A longer backfill continues in follow-up runs 10 s apart. |
| `POE2_GGG_EXCHANGE_REQUEST_TIMEOUT_MS` | `60000` | Timeout of a single GGG Currency Exchange request (one hour is ~1–4 MB). |
| `POE2_GGG_EXCHANGE_AVAILABILITY_DELAY_MINUTES` | `5` | Minutes after the full hour before that hour is requested (0–59); the running hour is never requested. |

Not configurable on purpose: input validation caps (`/api/history` max 100 ids and 200 characters per parameter, league names max 100 characters), the poe2scout API parameters (`perPage` 250, 8 data points) and the internal memory bounds of the per-client limiters.

## Server logging

Server-side logs go to stdout (the `pnpm dev` terminal or `docker logs`). Quiet by default; control verbosity with `POE2_SERVER_LOG_LEVEL`:

- `silent` – no app logs
- `error` – errors only
- `warn` – warnings and errors (default)
- `info` – plus scheduler lifecycle/catch-up and run/retry summaries
- `debug` – plus API requests, cache miss/revalidation hints, upstream/provider fetches with status/duration, per-item details, and trade API request/rate-limit logs
