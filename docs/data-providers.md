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

## GGG Currency Exchange

Besides the price provider, the server records hourly pair data from the public [GGG Currency Exchange API](https://www.pathofexile.com/developer/docs/reference#currencyexchange) (`https://web.poecdn.com/api/currency-exchange/poe2/<hour>`, no OAuth). The detail page shows it as the **Direct trades** section (hideable): traded volume of the item per hour (ranges up to 7 days) or per UTC day, and the items it was traded against with the volume weighted rate over the range, the span of the hourly averages and the rate of the last 24 hours compared with the price provider. The section is hidden for items without an exchange counterpart (uniques, tracked items, Precursor Tablets) and in the static demo. The market table adds a **GGG 24 h** column (volume of the last 24 recorded hours, valued at the current price in the target) and the market map can size its tiles by it (*GGG exchange 24 h*, URL `source=ggg`). Two more figures cover the last 24 recorded hours, on the detail page and as market table columns: the **typical supply** (median of the hourly order book lows against Divine, Exalted and Chaos) and the **rate swing** (how far the average rate of an hour typically is from the 24 h median; it includes real price moves and is not a bid/ask spread, which GGG does not publish). "Liquid only" in the movers and the market table hides the quarter of a category with the lowest supply value and items traded in less than half of the hours; categories where fewer than half of the items have GGG data use the provider volume or listing count. The GGG card in the server info shows how many traded items are matched to a price line; ids missing in the item table call for `pnpm ggg:item-map`. The footer names the GGG Currency Exchange as a data source while the recording is on.

Gold fees: a coin icon next to prices (dashboard and market table) and in the arbitrage loops shows the estimated Currency Exchange gold fee on hover. The per-unit fees come from poe2db (`pnpm ggg:gold-fees`, refreshed per patch), because GGG's API does not publish them. Whether the game charges per unit of the bought or of the given item is not confirmed, so the hover card names the bought-item figure and the alternative.

The experimental page `/arbitrage` (linked from the GGG card in the server info) first shows the loop between the three main currencies at the average rates of the last completed hour (amount and start currency adjustable, both directions): it is typically several percent "profitable" in one direction and lossy in the other for days, which shows how far hourly averages are from executable bid/ask prices (the exchange only publishes volumes and min/max order ratios). The item table then compares, per item, the direct rate against a selectable base currency (Exalted, Divine, Chaos) with the detour over the other main currencies. Because almost all items share the same bias, it ranks by the *notability* (distance of the deviation from the median of the filtered rows on the same detour, signed in loop direction: positive/green = the loop pays more than usual, negative/red = less) and shows its history over the last 6 windows. The window decides about filters, notability and the direction of the loop; the example loop itself is valued at the last completed hour (the window average, marked as such, when one of the ways had no trades in it), so it can end in a loss when the difference has turned. Below each loop stands the limit, the worst purchase rate (at least n items, or a maximum price per item when the loop buys less than one) that still returns the start amount, to compare with the offers in the game; a warning marks rows whose last hour differs from the window average by more than 10 %. GGG publishes completed hours only, so there are no live rates. "Plausible trades only" (on by default, URL `plausible=0`) hides loops that probably cannot be repeated and names the reasons: nothing on offer where the loop buys (the trades on that way were then sales to low bids), no bids where it sells, fewer than 3 units traded on a way in the window (`minUnits`), a way used in fewer than 12 of the last 24 hours (`minHours`), or a newest rate a factor of 1.5 away from its 24 h median. Switched off, those rows stay visible with a warning. The signal bars between the steps compare each amount (at least one whole item) with one hour of trades on that way; clicking a loop shows traded volume, supply or bids and trading hours per step; clicking a name there copies it for the search on the in-game exchange. Window (1–24 h, default 3 h), detour, minimum volume and price, maximum ratio span (default 1.5; it grows with the window length, 0 = off), notability limit, example amount (or "Auto": per item the smallest whole start amount for which the more valuable step of the loop, item or detour currency, comes out in whole units), maximum gold fee per cycle, sort (also by lowest gold cost or by profit per 10,000 gold) and a simple/detail view are configurable and kept in the URL. The "Gold" column shows the estimated gold fee of the example cycle and the paper profit per 10,000 gold, which does not depend on the example amount.

- **Server info:** tab **Database** shows the settings, the size of the stored pair data (JSON payload without database overhead, per league with a projection to the retention window) and the loading progress; tab **Scheduler** shows the last run, the countdown to the next one and the same progress. Per league the state is *no data yet*, *loading* (stored hours of the expected hours since the first stored hour, with a rough remaining time from the last run's speed) or *complete*; a running run shows the hour it is loading. The page refreshes every 10 s while a run or a backfill is going on. Tab **Rate limits** lists `web.poecdn.com` as a scheduler-only host (no visitor budget) and counts its requests as a separate series in the activity chart.

- **Day rollups:** after every run the task folds each completed UTC day into one row per item with totals per partner (`ggg_exchange_item_days`, a few MB per league over the retention), so long ranges read a few small rows instead of parsing every hour.
- **What is stored:** per recorded league and hour the pairs of the in-game exchange with traded volume, lowest/highest ratio and lowest/highest order book stock for both sides (`ggg_exchange_hours`, item ids compacted via `ggg_exchange_items`). `POE2_GGG_EXCHANGE_PAIRS` picks the pairs: `reference` (default; traded pairs with Divine, Exalted or Chaos, which cover almost every exchange item), `traded` (every traded pair) or `all` (also pairs that only had open orders). Rough size per league at 125 days retention: `reference` ~180 MB, `traded` ~300 MB, `all` ~450 MB.
- **Schedule:** the task `snapshot:ggg-exchange` runs 5 minutes after every full hour (`POE2_GGG_EXCHANGE_AVAILABILITY_DELAY_MINUTES`) and stores every published hour after the newest stored one. The running hour is never requested (GGG answers 404 and counts 4xx against its invalid request threshold). Requests share the per-host limiter of `server/utils/upstreamFetch.ts` with scheduler priority.
- **Backfill:** on the first run per league (`POE2_GGG_EXCHANGE_BACKFILL`, default on) the league start is found by binary search (~12 requests) and its history is loaded from there, bounded by `POE2_SNAPSHOT_RETENTION_DAYS`, in chunks of `POE2_GGG_EXCHANGE_MAX_HOURS_PER_RUN` hours. Every hour is ~1–4 MB (all leagues in one response), so a league month is roughly 2 GB of download spread over a few hours. The GGG history reaches back to the PoE2 launch (2024-12-06).
- **Retention:** like snapshots (`POE2_SNAPSHOT_RETENTION_DAYS`); leagues that are no longer recorded are removed 7 days after their newest hour.
- **Recorded leagues:** the same as for snapshots (`POE2_SNAPSHOT_LEAGUES`, else the current league).
- **Item names:** GGG only sends metadata ids; `shared/data/gggItems.json` (`pnpm ggg:item-map`, see [Development](development.md#ggg-item-map)) maps them to names.
- `pnpm db:export`/`db:import` and the SQLite → PostgreSQL import do not carry GGG exchange hours; the backfill loads them again.
- `/metrics`: `poe2_dash_ggg_exchange_hours` and `poe2_dash_ggg_exchange_latest_hour_timestamp_seconds` per league, plus the scheduler run gauges with `task="snapshot:ggg-exchange"`.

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
