# Data providers, caching & rate limits

## Exchange data provider

Exchange rates can come from either of two providers; the app normalizes both to the same cross-rate model (`primaryValue` per currency in the provider's reference currency):

| Provider | `POE2_EXCHANGE_PROVIDER` | Sparkline | Notes |
|---|---|---|---|
| [poe.ninja](https://poe.ninja) (default) | `poe.ninja` | ~7 days, percent-change per point | documented rate limit (~12 req / 5 min); currency markets use `/exchange/current/overview`, uniques use `/stash/current/item/overview` |
| [poe2scout](https://poe2scout.com/) | `poe2scout` | 8 daily points (7 days), absolute prices | no documented rate limit; currency markets use `/Currencies/ByCategory`, uniques use `/Uniques/ByCategory`; non-default categories also fetch the currency reference category |

- Provider code lives in `server/utils/providers/` behind a small `ExchangeProvider` interface; all upstream calls go through the per-host rate limiter in `server/utils/upstreamFetch.ts`.
- An unknown value falls back to `poe.ninja` with a server-side warning.
- The **current league** flag is always resolved from poe2scout (`IsCurrent`) and merged into `/api/leagues`, so the dashboard preselects the current league regardless of provider. A saved league is kept until the provider no longer serves it.
- `POE2_SNAPSHOT_LEAGUES` empty makes the snapshot task target the current (non-hardcore) league.
- Non-currency categories are separate `type` endpoints and are fetched on demand (one cached request per league+type).
- "Standard" / inactive leagues may return HTTP 200 with empty lines; the UI shows an explicit empty-state message.

The full list of upstream endpoints is in [API & interfaces](api.md#external-interfaces-used-by-the-server).

## Caching & rate-limit strategy

poe.ninja limit: **~12 requests / 5 minutes**. This is treated as the main constraint.

1. **Client never calls poe.ninja**. All requests go to Nuxt server routes (`/api/*`).
2. **Server response cache** (`defineCachedEventHandler`):
   - leagues: `maxAge = 6h` (`POE2_CACHE_LEAGUES_MINUTES`), SWR, key `leagues:${provider}`
   - exchange: `maxAge = 10min` (`POE2_CACHE_EXCHANGE_MINUTES`), SWR, key `exchange:${provider}:${league}:${type}`
3. **Server-side upstream rate limiter** (`server/utils/upstreamFetch.ts`):
   - minimum spacing of 5s between upstream requests per host (process-local priority queue)
   - scheduler reservation: requests of the snapshot task always get the next free slot; user-triggered fetches (cache misses/revalidations) may use at most `POE2_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` requests per host in any 5-minute window (default 8, `0` = scheduler only) and wait at most `POE2_UPSTREAM_INTERACTIVE_MAX_WAIT_SECONDS` (default 30) for a slot, otherwise the API answers 503 (SWR-cached responses keep serving the stale value)
   - on HTTP 429: host-wide cooldown (respects `Retry-After` when present, otherwise exponential backoff), max 3 retries
   - all values are configurable, see [Configuration → Limits](configuration.md#limits)
4. **Client-side dedupe/caching** (TanStack Query):
   - `staleTime = 5 min`, `gcTime = 30 min`
   - `refetchOnWindowFocus/reconnect = false`
   - retry disabled for 4xx (including 429), limited retries otherwise
   - query keys: `['leagues']`, `['exchange', league, type]`, `['history', league, type, target, ids]`
5. **Snapshots are conservative**: real `/api/exchange` upstream fetches record an interval-bucketed snapshot without extra calls; the scheduled task is only a backstop for configured pairs (see [Database & snapshot history](database.md)).

For a step-by-step description of which user action triggers which request, see [Data flow](data-flow.md).
