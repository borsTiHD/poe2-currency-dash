# PoE2 Currency Dashboard

Self-hosted Nuxt dashboard that visualizes Path of Exile 2 currency exchange rates from the [poe.ninja](https://poe.ninja) economy API.

## Features

- League selector (loaded dynamically from the poe.ninja leagues endpoint)
- Target-currency selector: all prices are shown as a cross-rate against the selected target
- Typical-currency quick picks (Divine / Exalted / Chaos / Vaal / Annul / Mirror) plus a searchable multi-select for any currency in the current category
- Category (`type`) selector for non-currency markets (Fragments, Essences, Runes, Uncut Gems, etc.)
- 7-day price chart from the poe.ninja sparkline (real API data)
- Optional local snapshot history (30/90/all) collected by a Nitro scheduled task
- Log-scale toggle for extreme-value items (Mirror of Kalandra etc.)
- Server-side proxy + caching + rate-limit protection (client never calls poe.ninja directly)
- Nuxt UI + Tailwind styling, TanStack Query for client server-state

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
  api/history.get.ts              # GET /api/history?league=&type=&target=&ids= (local snapshots)
  tasks/snapshot/exchange.ts      # Nitro scheduled task: collects snapshots
  utils/poeNinja.ts               # Upstream fetch + rate-limit spacing/backoff
  utils/snapshotStore.ts          # Nitro storage (fs) read/write helpers
shared/types/poe.ts               # Shared API/domain types
shared/types/constants.ts         # Types, defaults, cache TTLs
```

## Endpoints

### Upstream (poe.ninja, server-side only)

- `GET https://poe.ninja/poe2/api/economy/leagues`
- `GET https://poe.ninja/poe2/api/economy/exchange/current/overview?league={league}&type={type}`

### App server routes (used by the frontend)

- `GET /api/leagues`
  - Proxies league list.
  - Cached 6 hours (`defineCachedEventHandler`, SWR).
- `GET /api/exchange?league=<name>&type=<type>`
  - Proxies exchange overview for one league + type.
  - Cached 10 minutes per `league+type` (`defineCachedEventHandler`, SWR).
  - Validates `type` against known poe.ninja PoE2 types.
- `GET /api/history?league=<name>&type=<type>&target=<id>&ids=a,b,c`
  - Reads locally collected snapshots and returns cross-rate points in the requested target currency.
  - Returns `snapshotCount`; the UI uses this to enable/disable long ranges.

## Caching & rate-limit strategy

poe.ninja limit: **~12 requests / 5 minutes**. This is treated as the main constraint.

1. **Client never calls poe.ninja**. All requests go to Nuxt server routes (`/api/*`).
2. **Server response cache** (`defineCachedEventHandler`):
   - leagues: `maxAge = 6h`, SWR, key `leagues`
   - exchange: `maxAge = 10min`, SWR, key `exchange:${league}:${type}`
3. **Server-side upstream rate limiter** (`server/utils/poeNinja.ts`):
   - minimum spacing of 5s between upstream requests (process-local queue)
   - on HTTP 429: exponential backoff (respects `Retry-After` when present), max 3 retries
4. **Client-side dedupe/caching** (TanStack Query):
   - `staleTime = 5 min`, `gcTime = 30 min`
   - `refetchOnWindowFocus/reconnect = false`
   - retry disabled for 4xx (including 429), limited retries otherwise
   - query keys: `['leagues']`, `['exchange', league, type]`, `['history', league, type, target, ids]`
5. **Snapshot task is conservative**: default snapshots only `Standard` + `Currency` once per hour (1 upstream request/run). Configure via env:
   - `NUXT_SNAPSHOT_LEAGUES="Standard,Hardcore"`
   - `NUXT_SNAPSHOT_TYPES="Currency,Fragments"`
   - Keep `leagues * types` small (<= 2 per run is safe at hourly cadence).

## 7-day limitation & snapshot history

The poe.ninja exchange overview exposes a sparkline for roughly **7 days** (`sparkline.data[]` + `totalChange`). It does **not** provide arbitrary historical ranges.

To support longer ranges, the app collects its own history:

- Nitro task `snapshot:exchange` (`server/tasks/snapshot/exchange.ts`) runs hourly (`0 * * * *`, configured in `nuxt.config.ts`).
- Each run fetches the current overview (server-side, rate-limited) and stores `{ t, league, type, rates }` in Nitro storage (`fs` driver, `.data/snapshots/`).
- `rates` stores raw `primaryValue` per currency id (reference-unit agnostic for cross-rates).
- `/api/history` converts stored rates to the requested target at read time.
- The UI labels ranges transparently: **"7 days (API sparkline)"** vs **snapshot-based** ranges (enabled only when snapshots exist).

## Cross-rate calculation

`primaryValue` from poe.ninja is the value of 1 unit of an item in the endpoint's reference/primary denomination (same reference for all lines in a response). To display a price in a chosen target currency:

```text
price(coin in target) = primaryValue(coin) / primaryValue(target)
```

This also works when values are < 1 because both sides share the same reference unit; the ratio cancels the unit out. The same formula is used for sparkline points and snapshot history points (`app/utils/rates.ts`, `server/utils/snapshotStore.ts`).

## Notes

- "Standard" / inactive leagues may return HTTP 200 with empty lines; the UI shows an explicit empty-state message.
- Mirror-like items can distort linear charts; use the log-scale toggle or hide extreme values.
- Non-currency categories are separate `type` endpoints and are fetched on demand (one cached request per league+type).

## Data source

Data provided by [poe.ninja](https://poe.ninja). This project is not affiliated with Grinding Gear Games.
