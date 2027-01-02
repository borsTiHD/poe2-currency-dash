# Data Flow, Caching & Snapshots

This document describes what happens when a user changes selections in the frontend, which requests reach the Nuxt server, what is returned to the browser, and what is persisted (and where).

## Core principles

- The browser **never calls poe.ninja or poe2scout directly**. All data requests go to local Nuxt routes under `/api/*`.
- UI preferences live in the browser's `localStorage` (key `poe2-dashboard:settings:v1`): `league`, `type`, `range`, `logScale`, `invertRate`, plus per-category maps `targetIdByType`, `selectedIdsByType`, and `statCurrencyIdsByType` (currency selection, target, and market cards are stored independently per category). The category "All" (`allCategories`) has its own lists `allSelection` and `allCards` with items of any category. They are per browser and are not stored on the server.
- Hidden page sections ("Customize view" on the dashboard and detail page) are stored in the cookie `poe2-dashboard:hidden-sections` (comma-separated `page.section` keys), so the server renders the reduced layout without a flash. A hidden section is not rendered and does not load its data (hidden movers skip `/api/movers`); a notice at the end of the page lists hidden sections and shows them again.
- Further layout cookies: `poe2-dashboard:hints` (explanatory texts hidden via the settings menu or "Customize view"), `poe2-dashboard:hidden-nav` (header entries hidden via the settings menu; the entry of the open page stays visible) and `poe2-dashboard:hidden-columns` (columns hidden via the "Columns" menu of the dashboard and market tables).
- The currency detail route (`/currency/:id?league=…&type=…&target=…&range=…`) keeps `league`, `type`, `target`, and `range` in the URL query string. Changing the comparison currency or range updates the URL with `router.replace`. The detail chart's invert toggle is local UI state.
- Server-side caches and snapshots are shared by all users. What each price is made of is described in [Data sources](data-providers.md).

## Frontend requests

All client data fetching uses TanStack Query (`app/composables/usePoeApi.ts`). Client-side defaults: `staleTime` 5 minutes for exchange/history (1 hour for leagues), `gcTime` 30 minutes, no refetch on window focus or reconnect, and no retries for 4xx responses (including 429).

| User action | Requests triggered | Notes |
| --- | --- | --- |
| Initial load / league list needed | `GET /api/leagues` | Client caches for 1h. If no saved league exists, the current league (`isCurrent`) is preselected. |
| League or category (`type`) change | `GET /api/exchange?league=&type=` and `GET /api/history?…` for the new pair | New query keys. If the saved target no longer exists in the new category, it falls back to a default (`divine`, then `exalted`, then first line). Non-Currency categories can target `divine`/`exalted`/`chaos` via the grouped typical-currency reference options. |
| Comparison/target currency change | `GET /api/history` | `/api/exchange` already contains the category items plus typical reference rates, so only history is refetched for the new `target`. |
| Selected currencies change | `GET /api/history` | `ids` in the history query changes. No new exchange request. |
| Time range change | `GET /api/history` | Sends `since=<now − range>` and `resolution=60` (`24h`, `3d`, `7d`, `30d`, `90d`), the browser groups the hours further; sends `metaOnly=1` for `7d` while it falls back to the provider trend (see [Database](database.md#reading-history)); `all` sends `resolution=60` without `since`. |
| Stat card currencies change | `GET /api/history` | Configured stat card IDs are included in the history request IDs. Settings are also persisted to `localStorage`. |
| Invert rate, log scale, percent view, extreme visibility | none | Purely client-side transforms and chart options; persisted locally. |
| Click a currency row or market card | navigation to `/currency/:id?league=…&type=…&target=…&range=…` plus `GET /api/history` if needed | Exchange data can be reused from the client query cache; detail history uses `[currencyId, targetId]`. |
| Change comparison currency/range on detail page | URL update and `GET /api/history` | `target` and `range` are written to the URL query. |
| Invert chart on detail page | none | Local state applied to the detail series and chart. |

### Client-side derivation

After `/api/exchange` and `/api/history` arrive, the dashboard derives display data in the browser:

- `resolveLines()` turns exchange lines/items into `ResolvedLine[]`. poe.ninja sparklines follow the price in the currency an item is traded most against (`maxVolumeCurrency`); they are converted to the reference currency first. For the provider's `7d` trend of another category every view therefore also loads the `Currency` exchange (`useCurrencyReference`, same cached `/api/exchange` response); prices do not wait for it.
- With the category "All" the dashboard loads one `/api/exchange` (and for snapshot ranges one `/api/history`) per category with selected items, at most 6 categories, and takes the movers from `/api/market`.
- `displaySeries` combines the exchange data (current values and API sparkline) with the snapshot points returned by the server for the selected range, reconstructs cross-rate sparkline values, and applies inversion client-side.
- For aggregated history points, inversion reciprocates values and swaps high/low (`invertHistoryPoint`); the range change uses the first point's open and the last point's close, while mini sparklines use close values.
- Chart, table, stat cards, range labels, and tooltips are computed from these client-side series.
- The selected range's percentage change and mini sparklines come from `seriesForRange()` in `app/utils/rates.ts`: snapshot history, or the API sparkline while `7d` falls back to the provider trend (`series.external`).
- History charts (`CurrencyChart.client.vue`) draw close lines with min/max bands for aggregated OHLC points. The tooltip shows open, high, low and close for a single item, close and low – high for several items, and only one value when an interval has a single snapshot or all its values are the same. Fixed-range grids use `resolutionMinutes` when present, falling back to `snapshotIntervalMinutes`. The detail page (`ChartSection.vue`) adds a Line/Candles toggle; the candle overlay renders wicks (high/low) and bodies (open/close) from the OHLC points.

## Nuxt server endpoints

### `GET /api/leagues`

- Returns `PoeLeague[]`: `{ id, name, isCurrent, url?, realm? }`.
- Cached in the server process for 6h (`POE2_CACHE_LEAGUES_MINUTES`) with SWR, per provider (`getLeagues()` in `server/utils/leagues.ts`). An empty or failed answer keeps the previous list and is requested again after 10 minutes. It is loaded with the priority of the scheduler, so it does not wait behind a whole snapshot run after a start; without any list a failure is answered for 30 seconds before the next request.
- Leagues come from the configured provider. `isCurrent` is always merged from poe2scout's league endpoint (`IsCurrent`), even when the exchange provider is poe.ninja.
- Makes no snapshot writes.

### `GET /api/exchange?league=&type=`

- Validates `league` and `type` (currency-market categories plus the nine unique item categories).
- Recorded exchange categories are calculated from the stored GGG hours without an upstream call (`loadGggOverview()` in `server/utils/gggOverview.ts`, see [Data providers](data-providers.md#prices-from-ggg-data)); the response then carries `priceSource: "ggg"` and `pricesUntil` (end of the newest hour). The GGG task drops the cached response after new hours.
- Everything else uses the configured provider (`server/utils/providers/`), normalizes the response, and returns:

```json
{
  "league": "Conquerors of Wraeclast",
  "type": "Currency",
  "fetchedAt": 1797431400000,
  "source": "live",
  "provider": "poe.ninja",
  "sparklineWindowHours": 168,
  "core": { "items": [], "rates": { "exalted": 204, "chaos": 28 }, "primary": "divine" },
  "lines": [
    {
      "id": "exalted",
      "primaryValue": 0.004427,
      "volumePrimaryValue": 18440,
      "sparkline": { "totalChange": 12.3, "data": [0, 1.2, "…"] }
    }
  ],
  "items": [
    { "id": "exalted", "name": "Exalted Orb", "image": "https://…", "category": "Currency" }
  ]
}
```

- Implemented as `defineCachedEventHandler`, cached 10 minutes (`POE2_CACHE_EXCHANGE_MINUTES`) with SWR, key `exchange:${provider}:${league}:${type}`. The response's `fetchedAt` is the time the cached payload was produced, so it can be up to the cache age old. SWR ends after one hour (`EXCHANGE_MAX_STALE_MS` in `server/utils/exchangeCache.ts`): the first visitor after a longer break waits for the new prices and gets the old ones only when the provider fails; after a failure the old ones are shown without waiting for one minute.
- **On a real upstream fetch** (cache miss or SWR revalidation) the server:
  1. Calls the configured provider through the shared per-host rate limiter (`server/utils/upstreamFetch.ts`: minimum 5s spacing per host, priority queue where snapshot task requests go first, user-triggered requests limited to `POE2_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` per 5 minutes and `POE2_UPSTREAM_INTERACTIVE_MAX_WAIT_SECONDS` queue time (else 503), host-wide 429 cooldown, 15s timeout, empty body → `null`).
  2. Normalizes the provider payload.
  3. Best-effort records a snapshot in the database via `recordSnapshotFromOverview()`, but only for recorded pairs (`POE2_SNAPSHOT_LEAGUES` × `POE2_SNAPSHOT_TYPES`, see below); snapshot failures are logged and never break the live response.
- **On a cache hit** no upstream request is made and no snapshot is written.

Provider specifics:

- `poe.ninja` (default): `GET /poe2/api/economy/leagues`, `GET /poe2/api/economy/exchange/current/overview?league=&type=` for currency-market types, and `GET /poe2/api/economy/stash/current/item/overview?league=&type=` for unique item types (`UniqueWeapons`, `UniqueArmours`, `UniqueAccessories`, `UniqueFlasks`, `UniqueCharms`, `UniqueJewels`, `UniqueSanctumRelics`, `UniqueTablets`, `PrecursorTablets`). Unique lines are normalized to the same `ExchangeLine` shape (stable `detailsId`/`itemId`, `baseType`, `listingCount`, `corrupted`, `levelRequired`, `variant`, icon and `sparkLine` → `sparkline`); `primaryValue` is again in Divine and can be converted with `core.rates`. The sparkline has 7 daily percent-change points. Exchange trends are relative to the price 7 days ago, which is not part of the points, so the provider adds it as `0`; stash trends start with `0` six days ago and get a leading `null`, so both have 8 points over `sparklineWindowHours` = 168 and line up by index.
- `poe2scout`: `GET /poe2/Leagues`, `GET /poe2/Leagues/{league}/Currencies/ByCategory?category=&perPage=250&dataPoints=8&frequencyHours=24` and `GET /poe2/Leagues/{league}/Uniques/ByCategory?Category=&perPage=250&dataPoints=8&frequencyHours=24`. Values are normalized to `primaryValue` with `exalted` as the reference; the 8 daily absolute prices are converted into a percent-change sparkline (`sparklineWindowHours` = 168). Unique categories map to poe2scout categories `weapon`, `armour`, `accessory`, `flask`, `jewel`, `sanctum` and `map` (charms map to flask; tablets to map). For non-Currency categories the provider also fetches the `currency` category to expose Divine/Exalted/Chaos reference rates in `core.rates` (`1 / primaryValue`, i.e. units of currency per 1 primary). Provider selection is set by `POE2_EXCHANGE_PROVIDER` (`poe.ninja` or `poe2scout`; an unknown value warns and falls back to `poe.ninja`).

### `GET /api/history?league=&type=&target=&ids=&since=&metaOnly=&resolution=`

- Reads local snapshots from the database (SQLite or PostgreSQL) through Drizzle (`server/utils/snapshotStore.ts`). Responses are cached in memory per league/type/target/ids/`since` bucket/resolution until the next snapshot of that league/type is stored (at most 10 minutes); the endpoint never calls upstream APIs or writes snapshots.
- Query parameters:
  - `league` (required), `type` (default `Currency`), `target` (required)
  - `ids`: comma-separated currency IDs to compute; if omitted, all IDs seen in the loaded snapshots are returned
  - `since`: optional epoch milliseconds; only snapshots with `t >= since` are loaded and parsed
  - `metaOnly=1`: only compute and return metadata (`snapshotCount`, `availableFrom`, `availableTo`); no `rates` JSON is read/parsed
  - `resolution`: optional `raw` (default when omitted), `auto`, or a positive integer number of minutes. With a resolution, each series is grouped into time buckets and returned as OHLC points (`o`, `h`, `l`, close `v`); `auto` returns raw points up to 3.5 days of data, 4h up to 45 days, daily up to 400 days, and weekly beyond that.
  - Non-Currency categories may use `target=divine|exalted|chaos`; every snapshot stores the typical currency reference rates alongside the category items.
- Returns:

```json
{
  "league": "Conquerors of Wraeclast",
  "type": "Currency",
  "target": "divine",
  "points": {
    "exalted": [{ "t": 1797009600000, "o": 0.0044, "h": 0.0045, "l": 0.0043, "v": 0.004427 }]
  },
  "volumes": {
    "exalted": [{ "t": 1797009600000, "v": 14211 }]
  },
  "availableFrom": 1797000000000,
  "availableTo": 1797431400000,
  "snapshotCount": 1400,
  "snapshotIntervalMinutes": 60,
  "resolutionMinutes": 1440
}
```

- Each point value is computed at read time as `rates[coinId] / rates[targetId]` from the stored snapshot rates. Raw points only contain `t` and `v`; aggregated points additionally contain `o`/`h`/`l` (with `v` as close). `snapshotCount` and `availableFrom`/`availableTo` always describe the total stored history for the league/type pair (used by the range selector), regardless of `since`, `metaOnly`, or `resolution`.
- `resolutionMinutes` reports the effective aggregation bucket (`null` for raw points). With `metaOnly=1`, `points` contains empty arrays for the requested IDs (or `{}` when no IDs were passed) and `resolutionMinutes` is `null`.
- OHLC aggregation happens only at read time in `server/utils/historyAggregate.ts`; stored snapshots stay raw, so resolution choices can change freely. Volume points use the same resolution buckets with simple bucket averages (`volumes` map in the response). The providers only deliver the current `volumePrimaryValue` (poe.ninja exchange categories) and no volume history, so it accrues from new snapshots; GGG priced categories and filled gaps take it from the exchange hours. Categories/providers without volume data return empty volume series and the UI shows a placeholder.
- Target options are grouped: **Typical currencies** (Divine/Exalted/Chaos) first, then the selected category's items. For non-Currency categories the typical primary values are derived from `core.primary` + `core.rates` (`targetPrimaryValue = 1 / rate`); when the category is `Currency`, its real lines take precedence and duplicate typical IDs are omitted from the category group.

## Snapshots

### What is stored

Table `snapshots` (`server/database/sqlite/schema.ts` / `server/database/postgres/schema.ts`, Drizzle ORM with Node `node:sqlite` or `pg`, selected by `POE2_DATABASE_URL` in `server/utils/db.ts`):

| Column | Meaning |
| --- | --- |
| `league` | League name, e.g. `Conquerors of Wraeclast` |
| `type` | Category, e.g. `Currency`, `Fragments`, … |
| `t` | Unix timestamp in milliseconds, floored to the configured snapshot bucket (`snapshotBucket`, default 60 min) |
| `rates` | JSON object `{ [currencyId]: primaryValue }` for every line in the category at fetch time |
| `volumes` | Nullable JSON object `{ [itemId]: volumePrimaryValue }` from the provider (poe.ninja exchange categories) or the GGG hours; null for categories/providers without volume data |
| `source` | `ggg` for snapshots calculated afterwards from GGG exchange hours, null for snapshots taken at the time (provider prices or the newest GGG hours) |

Example row:

```json
{
  "league": "Conquerors of Wraeclast",
  "type": "Currency",
  "t": 1797431400000,
  "rates": {
    "divine": 1,
    "exalted": 0.004427,
    "chaos": 0.032,
    "alch": 0.00445,
    "mirror": 176284.08
  }
}
```

- **No arbitrary target rate is stored.** Snapshots store raw `primaryValue` values in the provider's primary reference currency (for poe.ninja PoE2 currently `divine`, for poe2scout `exalted`); the target currency is supplied when `/api/history` is read. Non-Currency snapshots also include the three typical currency reference primary values (`divine`, `exalted`, `chaos`) so category items can be compared with them historically.
- `primaryValue` of the reference currency is ensured to exist (set to `1` if missing). Only finite positive numbers are kept.
- **Not stored in snapshots:** target currency, selected currencies, inverted rates, sparkline/history arrays, names, icons, or range/UI settings. Names, icons, groups, base types and listing counts live separately in the `item_catalog` table (upserted on every stored snapshot) for the snapshot-only market table (`/api/market`). Provider `volumePrimaryValue` values are stored in the nullable `volumes` map when available (poe.ninja exchange categories); categories/providers without volume data have null volumes.
- A snapshot contains all lines of the category for that league/type pair, so later reads can compute any coin/target pair without storing it for each pair. `core.rates` uses the normalized provider semantics of units of target currency per 1 primary (poe.ninja returns e.g. `{ exalted: 204, chaos: 28 }` for `primary: divine`; poe2scout derives `1 / primaryValue` for typical currencies).

### Cross-rate math

```text
price(coin → target) = rates[coin] / rates[target]
```

The reference unit cancels out, so the stored data is target-independent. For example, with `rates.divine = 1`, `rates.exalted = 0.004427`, `rates.chaos = 0.032`:

- `exalted` in `divine` = `0.004427`
- `divine` in `exalted` = `1 / 0.004427 ≈ 225.9`
- `chaos` in `exalted` = `0.032 / 0.004427 ≈ 7.23`

### When snapshots are written

- Only for **recorded pairs**: `POE2_SNAPSHOT_LEAGUES` (or the automatically chosen current league) × `POE2_SNAPSHOT_TYPES`, plus `TrackedItems` when the trade integration is on (`server/utils/recording.ts`). Other leagues and categories are live-only: they show current prices and the provider's 7-day trend, but no own history, so users never see history that only exists because someone happened to open a page.
- From `/api/exchange` on a real upstream fetch (cache miss or SWR revalidation) for a recorded pair, in addition to the scheduler (no extra upstream calls).
- From the Nitro scheduled task `snapshot:exchange` (`server/tasks/snapshot/exchange.ts`), scheduled at runtime by `server/plugins/snapshotScheduler.ts` every `POE2_SNAPSHOT_INTERVAL_MINUTES` minutes (default 60, aligned to interval boundaries). The task records snapshots for `POE2_SNAPSHOT_LEAGUES` × `POE2_SNAPSHOT_TYPES`. If `POE2_SNAPSHOT_LEAGUES` is empty, the current non-hardcore league (resolved via poe2scout `IsCurrent`) is used.
- Uniques, Precursor Tablets and everything else that is not priced from GGG data cost one request to the configured provider. For GGG priced categories the task needs none (except for names and icons once a day), and the GGG task updates the running snapshot after every new hour.
- Missing intervals are filled from the stored GGG exchange hours after each GGG run (`source = 'ggg'`), see [Database](database.md#filling-missing-snapshots).
- Writes are idempotent per configured interval bucket: a snapshot in the same `(league, type, t)` bucket is replaced via upsert rather than creating an extra row.
- Changing `POE2_SNAPSHOT_INTERVAL_MINUTES` is safe and non-destructive: existing rows keep their timestamps, new rows use the new bucket size. Mixed history (e.g. 30-min then hourly) remains queryable; `/api/history` reports the active interval and effective resolution, fixed-range charts use the resolution grid (falling back to the snapshot interval for raw points), and `all` uses the actual returned timestamps.

### Retention & growth

- Retention is time-based: rows older than `POE2_SNAPSHOT_RETENTION_DAYS` (default **125** days; e.g. **90**) are deleted per `(league, type)` pair on the next snapshot write and globally (all pairs, also ones nobody writes to anymore) at the start of every `snapshot:exchange` run. This stays independent of the snapshot interval and of cadence changes.
- Pairs that are no longer recorded (removed from the config, an earlier automatic league, data from older versions that also stored unrecorded pairs) are deleted by that run once their newest snapshot is older than 7 days (`UNRECORDED_SNAPSHOT_GRACE_MS`). The grace period protects against config typos and short league lookup failures; the cleanup is skipped while the automatic league cannot be resolved.
- Max unique rows per pair per day: 24 at hourly default (48 at 30-min cadence). A single category snapshot currently stores roughly 1–3 KB of JSON for `Currency` (~53 lines).
- The number of pairs is bounded by the configuration (`leagues × types`); user traffic does not add pairs.
- Read performance: `metaOnly=1` avoids reading rate rows (used while `7d` shows the provider trend, which only needs the snapshot count/bounds for the range selector); `since` limits rows to the selected snapshot range. `all` reads all stored rows for the pair.

## Where data is stored

| Location | Contents | Scope |
| --- | --- | --- |
| Browser `localStorage` (`poe2-dashboard:settings:v1`) | Personal UI settings (`league`, `type`, `range`, `logScale`, `invertRate`, per-category `targetIdByType`/`selectedIdsByType`/`statCurrencyIdsByType`) | Per browser |
| Browser `localStorage` (`poe2-dashboard:recent-items:v1`) | Last 6 items opened from the header search | Per browser |
| Browser cookies (`poe2-dashboard:hidden-sections`, `:hints`, `:hidden-nav`, `:hidden-columns`) | Hidden page sections, explanatory texts, header entries and table columns | Per browser |
| TanStack Query client cache | Response cache for `/api/leagues`, `/api/exchange`, `/api/history` (5 min stale for exchange/history, 1h for leagues) | Per browser tab/session |
| Server caches | `/api/leagues` (6h SWR, own cache in `server/utils/leagues.ts`) and `/api/exchange` (10min SWR, Nitro cached handler) | Shared across users |
| In-process history cache | `/api/history` responses until the next snapshot of the league/category (max 10 min) | Shared across users, per server process |
| SQLite (`POE2_DATABASE_PATH`, default `.data/snapshots.sqlite`) or PostgreSQL (`POE2_DATABASE_URL`) | Persistent snapshot rows `(league, type, t, rates)` | Shared across users, persists across restarts; mount a Docker volume to keep it |

### Tracked items & GGG Trade integration

- `server/utils/tradeConfig.ts` resolves the tracked items JSON path (`POE2_TRADE_ITEMS_CONFIG`, default `tracked-items.json` next to `POE2_DATABASE_PATH` so Docker's `/data` volume persists it). The default template lives at `config/tracked-items.json` (tracked in git and copied into the Docker runtime image); on first start it is copied to the runtime path if missing. Profiles support `id`, `label`, `baseType` and/or `name` (at least one), `rarity`, `minItemLevel`/`maxItemLevel`, `minQuality`, `corrupted`, `instantBuyout` (default true = trade status `securable`), `onlineOnly`, `enabled`; changes are re-read on each scheduler run/API request.
- `server/utils/tradeApi.ts` handles the GGG Trade website API (`POST /api/trade2/search/poe2/{league}`, `GET /api/trade2/fetch/{ids}?query={id}`) using a single global queue, dynamic `X-Rate-Limit-*` header parsing, `Retry-After`/429 cooldown and the app's User-Agent. Listing prices are converted to the provider's primary currency using the latest local `Currency` snapshot rates.
- `server/plugins/tradeScheduler.ts` ensures the config file exists and schedules `snapshot:trade-items` (`server/tasks/snapshot/trade-items.ts`) shortly after startup and every `POE2_TRADE_ITEM_INTERVAL_MINUTES` (default 120, env kill switch `POE2_TRADE_ENABLED=false`). The task writes latest quotes (including the item icon URL from the trade fetch response, if any) to `tracked_item_quotes` and appends `TrackedItems` snapshots with profile prices plus typical currency reference values. Rate-limited runs stop remaining profiles and keep previous quotes. Items added or changed in the admin area are fetched right away by the same task (payload `profileIds`, `server/utils/tradeItemRefresh.ts`), never next to another run.
- `/api/exchange?type=TrackedItems` is handled locally (no upstream provider call) and builds lines from the quote table + config + 7-day tracked-item snapshots; after each trade run/retry the task removes that league's cached response, so new prices/icons show up without waiting for the 10-minute cache; only shown in the category selector when trade is enabled (`/api/config` reports `tradeEnabled`).
- The price check (`app/pages/price-check.vue`, components in `app/components/item-editor/` and `app/components/item/`) has no server part: the pasted item text is read in the browser (`app/composables/useItemImport.ts`): parsed (`app/utils/itemText.ts`), matched to GGG stat ids with the committed `shared/data/tradeStats.json` (`app/utils/tradeStatMatch.ts`), turned into the state of the item editor (`app/utils/itemEditor.ts`) and from there into a link to the official trade site (`buildTradeSearchBody` in `shared/utils/tradeQuery.ts`, `app/utils/tradeLink.ts`: gzip+base64url encoded query path). The search is kept behind the `#` of the address (`app/utils/itemEditorLink.ts`), which browsers do not send to the server. Known prices next to it come from `/api/items`, `/api/exchange` and `/api/tracked-items`.
- The [armoury](armoury.md) (`app/pages/armoury.vue`) has no server part either: pasted items are parsed in the browser, placed by `app/utils/gearPaste.ts` and stored in `localStorage` (`app/composables/useArmoury.ts`). A link of GGG Trade is unpacked there, too, and stored as the search of a wish (`app/utils/gearWish.ts`). Sums, requirements and the search in the gear are calculated there as well (`app/utils/gearStats.ts`, `app/utils/gearSearch.ts`), and so are the resistances (`app/utils/resistances.ts`, rules in `app/utils/resistanceRules.ts`, settings of the character in the set), the differences of a swap (`app/utils/gearCompare.ts`) and the costs (`app/utils/gearCosts.ts`), which use the `Currency` prices of `/api/exchange` when they are in several currencies. A shared set is packed into the part of the address behind `#` (`#set=<version>.<packed JSON>`, `app/utils/gearShare.ts`), which never reaches the server; opened ones are only shown until they are taken over. It only requests item pictures (`/api/item-art`) and the known prices like the price check; a search opens as a prepared link on GGG's site.

### Static demo build (GitHub Pages)

- `pnpm generate:demo` (`NUXT_DEMO_BUILD=true nuxt generate`) builds a server-less SPA (`ssr: false`, Nitro preset `github_pages`, server `api/plugins/tasks/middleware` ignored) into `.output/public`. `NUXT_APP_BASE_URL` sets the sub-path (e.g. `/poe2-currency-dash/`), `NUXT_PUBLIC_REPOSITORY_URL` adds the "self-host" link in the demo banner. `pnpm dev:demo` runs the same mode in dev.
- Only in that build `app/demo/demoApi.client.ts` is registered (via `nuxt.config.ts`): it patches `globalThis.fetch` and answers same-origin `/api/*` in the browser (`app/demo/demoApi.ts`): `/api/config` (trade and server info on), `/api/leagues` (fixture league), `/api/exchange` (fixture prices, 7d sparklines from the same demo model; `TrackedItems` from demo profiles), `/api/history`, `/api/movers` and `/api/market` (synthetic history of `shared/utils/demoHistory.ts`: 120 days of hourly points, seeded sine waves per id on a log scale, anchored so the newest point equals the fixture price), `/api/items`, `/api/tracked-items`, `/api/ggg-exchange/arbitrage` (made-up exchange hours around the demo prices, evaluated with the same code as the recorded ones) and `/api/server-info` (made-up scheduler runs, retry queue and timelines; the version always counts as up to date); everything else returns 404. Every page load gets a fresh seed, and a banner plus page notes mark all values as demo data. The pages send the same requests as on a server; `useDemoBuild()` only changes texts, hides views without demo data and counts every league and category as recorded.
- The fixture lives in `app/demo/fixture/` (`index.json` + one lazily loaded JSON chunk per category) and is created with `pnpm demo:fixture [--url http://localhost:3000] [--league <name>] [--types Currency,Runes]` from a running instance's `/api/leagues` + `/api/exchange` (server cache/rate limits apply). It is committed, so builds never call upstream APIs.
- `.github/workflows/pages.yml` builds and deploys it to GitHub Pages after every successful release (and manually).

Environment variables related to snapshots:

- `POE2_DATABASE_PATH`: SQLite file path (absolute or relative to project root)
- `POE2_DATABASE_URL`: optional `postgres://`/`postgresql://` URL; when set, PostgreSQL is used instead of SQLite (migrations run automatically)
- `POE2_DATABASE_IMPORT_SQLITE`: with PostgreSQL, `true` imports the SQLite file at `POE2_DATABASE_PATH` once on startup (recorded in `app_meta`, existing rows kept); unset logs a hint if that file has data, `false` skips the check
- `POE2_SNAPSHOT_RETENTION_DAYS`: how many days of snapshots are retained per league/type pair (default 125; e.g. 90)
- `POE2_SNAPSHOT_LEAGUES`: comma-separated leagues for the scheduled task; empty = current non-hardcore league
- `POE2_SNAPSHOT_TYPES`: comma-separated categories for the scheduled task (default `Currency`)
- `POE2_SNAPSHOT_INTERVAL_MINUTES`: snapshot cadence and bucket size in minutes (default 60; e.g. 30 for half-hourly)
- Limits (`POE2_UPSTREAM_*`, `POE2_CACHE_*`, `POE2_HISTORY_RATE_LIMIT_PER_MINUTE`, `POE2_TRADE_REQUEST_*`, `POE2_SCHEDULER_RETRY_*`): see the Limits table in [Configuration](configuration.md#limits) and `.env.example`; resolved in `server/utils/limits.ts`
- `POE2_SERVER_LOG_LEVEL`: server log verbosity (`silent`, `error`, `warn`, `info`, `debug`; default `warn`).

Server logging uses `server/utils/serverLog.ts` and writes to stdout/stderr, so logs are visible in the `pnpm dev` terminal or via `docker logs`. `info` adds scheduler/run summaries and startup catch-up messages; `debug` adds per-request API logs, upstream provider fetches with status/duration, cache miss/revalidation hints, trade API requests and per-item scheduler details.

Drizzle schema migrations live in `server/database/sqlite/migrations` and `server/database/postgres/migrations` and are applied automatically on first database use. Keep migration files append-only once pre-release databases exist and add future schema changes with `pnpm db:generate`; legacy pre-cleanup databases require `pnpm db:export`/`pnpm db:import`.
