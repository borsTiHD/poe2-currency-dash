# Data sources, caching & rate limits

A version for visitors is part of the app: **Where the data comes from** (`/data-info`, linked in the footer, the settings and the mobile menu). It adapts to the settings of the server.

| Data | Source | New data |
|---|---|---|
| Currency exchange (currency, runes, essences, ...) of recorded leagues and categories | calculated here from the [GGG data](#prices-from-ggg-data) | every hour, about 5 minutes past the hour |
| Currency exchange of all other leagues and categories | poe.ninja or poe2scout | on request, cached for 10 minutes |
| Uniques and Precursor Tablets | poe.ninja or poe2scout (estimates from listings) | on request, cached for 10 minutes |
| Tracked items | [GGG Trade](trade.md#price-estimate) (listings) | every 2 hours |
| Names, icons, category lists | poe.ninja or poe2scout | once a day for GGG priced categories |
| Gold fees | poe2db, committed table | with new versions |

## Exchange data provider

For recorded leagues the prices of the exchange categories (currency, runes, essences, ...) are calculated from the [GGG data](#prices-from-ggg-data). Everything else comes from one of two providers; the app normalizes both to the same cross-rate model (`primaryValue` per currency in the provider's reference currency):

| Provider | `POE2_EXCHANGE_PROVIDER` | Sparkline | Notes |
|---|---|---|---|
| [poe.ninja](https://poe.ninja) (default) | `poe.ninja` | ~7 days, percent-change per point | documented rate limit (~12 req / 5 min); currency markets use `/exchange/current/overview`, uniques use `/stash/current/item/overview` |
| [poe2scout](https://poe2scout.com/) | `poe2scout` | 8 daily points (7 days), absolute prices | no documented rate limit; currency markets use `/Currencies/ByCategory`, uniques use `/Uniques/ByCategory`; non-default categories also fetch the currency reference category |

- Provider code lives in `server/utils/providers/` behind a small `ExchangeProvider` interface; all upstream calls go through the per-host rate limiter in `server/utils/upstreamFetch.ts`.
- An unknown value falls back to `poe.ninja` with a server-side warning.
- The **current league** flag is always resolved from poe2scout (`IsCurrent`) and merged into `/api/leagues`, so the dashboard preselects the current league regardless of provider. A saved league is kept until the provider no longer serves it.
- `POE2_SNAPSHOT_LEAGUES` empty makes the snapshot task target the current (non-hardcore) league. While poe2scout cannot be reached, the server keeps recording the last known league; `Standard` is only used when none is known.
- Non-currency categories are separate `type` endpoints and are fetched on demand (one cached request per league+type).
- "Standard" / inactive leagues may return HTTP 200 with empty lines; the UI shows an explicit empty-state message.

The full list of upstream endpoints is in [API & interfaces](api.md#external-interfaces-used-by-the-server).

## Prices from GGG data

poe.ninja calculates its currency exchange prices from the public GGG Currency Exchange hours. In a check over 9 days of one league 99.7 % of about 49,000 stored poe.ninja prices could be recalculated from them within 1 %. So this server does it itself for the recorded leagues and exchange categories (`POE2_GGG_EXCHANGE_PRICES`, default on, `server/utils/gggOverview.ts`):

- **Method:** per item the pair with Divine, Exalted or Chaos Orbs in which most units were traded in the 6 newest completed hours, like poe.ninja. The price itself only looks back as far as needed: from the newest hour until 20 Divine Orbs were traded in that pair, at most 6 hours. It is volume weighted and converted with the newest rate of the main currency. The shown volume stays the average over 6 hours.
- **Why not always 6 hours:** the average lags behind when prices move. Compared with the trades of the following hour (330 hours of one league), the typical error fell from 4.7 to 2.9 % for items with a turnover above 500 Divine Orbs per hour and from 8.6 to 6.8 % between 50 and 500. Below 5 it stayed about the same (39 %), and windows longer than 6 hours were worse for every item. So prices can differ from poe.ninja while they move, and charts show more of the hourly ups and downs.
- **Updates:** after every GGG run (about 5 minutes past the hour) the live prices, the running snapshot and the price alerts are updated. poe.ninja usually has the same hour later.
- **Still from the provider:** uniques and Precursor Tablets (not traded on the exchange), leagues and categories that are not recorded, and names, icons and category lists. Those are refreshed once a day, and at once when an item is traded that no category lists yet (new league or patch).
- **Items without a match:** lines of the provider whose name is missing in `shared/data/gggItems.json` keep the provider price; their category is requested every hour until the item table is updated.
- **Fallback:** the provider answers while the newest stored hour is more than 3 hours old, during a backfill, in the first 6 hours of a league and while no names are known.
- **Only with poe.ninja:** with `POE2_EXCHANGE_PROVIDER=poe2scout` all prices come from poe2scout, because the calculation was not compared with it.
- **7 days:** GGG priced categories always use own snapshots. Together with [gap filling](database.md#filling-missing-snapshots) they reach back to the league start; with gap filling switched off a new installation starts with a short history.
- **Server info:** tab **Database** shows whether the calculation is active, tab **Scheduler** how many provider requests are left per run.

### Accuracy

How far a price is from the volume weighted average of the following hour, measured over 330 hours from the first two weeks of one league:

| Turnover of the item | Typical error | Every tenth price is off by more than |
|---|---|---|
| above 500 Divine Orbs per hour | 3 % | 9 % |
| 50 to 500 | 7 % | 20 % |
| 5 to 50 | 14 % | 40 % |
| below 5 | 40 % | a factor of 3 |

The trades behind a price are 35 to 95 minutes old on average for items with many trades, and up to 5 hours older for rarely traded ones. Prices are averages of completed trades, not offers, and the gold fee is not included.

### Converted prices

Every price is made from one pair, the one with the most traded units (`tradeCurrency`), and stored in Divine Orbs. In any other currency it is converted with the rate of the main currencies. The markets of an item do not match exactly, so a converted price is less accurate. In the same 330 hours the rate of direct trades (pairs with a turnover of at least 20 Divine Orbs per hour) typically differed by 10 to 13 % from the converted price, in every tenth case by more than a third. Prices converted into Divine tended to be about 12 % too low, into Exalted about 8 % too high.

- **Marking:** the UI puts a `≈` in front of converted prices. The hover card (on the detail page a line below the prices) names the currency the item is mostly traded against and the rate of the direct trades. The rule is `priceConversion` in `shared/utils/priceOrigin.ts`.
- **Direct rate** (`directRates`): made like the price, but only given when at least 20 Divine Orbs were traded in that pair within the 6 hours. It is informational; charts, changes, alerts and the portfolio use the converted price.
- **Exalted and Chaos Orbs** are always priced against the Divine Orb, so between Exalted and Chaos the price is converted too.
- **Arbitrage check:** `/arbitrage` uses no converted prices. Every step is calculated with the rate from the trades of exactly that pair, so it shows the difference the `≈` points to.
- **Provider prices:** poe.ninja names the main currency of exchange items (`maxVolumeCurrency`), so its prices are marked as well, without a direct rate. Uniques, Precursor Tablets, tracked items and all prices from poe2scout have no such information and are never marked.
- **History:** snapshots do not store the currency, so charts carry no mark. The market table over all categories takes it from the newest GGG hours; categories priced by the provider are not marked there.

## GGG Currency Exchange

Besides the price provider, the server records hourly pair data from the public [GGG Currency Exchange API](https://www.pathofexile.com/developer/docs/reference#currencyexchange) (`https://web.poecdn.com/api/currency-exchange/poe2/<hour>`, no OAuth). The detail page shows it as the **Direct trades** section (hideable): traded volume of the item per hour (ranges up to 7 days) or per UTC day, and the items it was traded against with the volume weighted rate over the range, the span of the hourly averages and the rate of the last 24 hours compared with the price shown. The section is hidden for items without an exchange counterpart (uniques, tracked items, Precursor Tablets) and in the static demo. The market table adds a **GGG 24 h** column (volume of the last 24 recorded hours, valued at the current price in the target) and the market map can size its tiles by it (*GGG exchange 24 h*, URL `source=ggg`). Two more figures cover the last 24 recorded hours, on the detail page and as market table columns: the **typical supply** (median of the hourly order book lows against Divine, Exalted and Chaos) and the **rate swing** (how far the average rate of an hour typically is from the 24 h median; it includes real price moves and is not a bid/ask spread, which GGG does not publish). "Liquid only" in the movers and the market table hides the quarter of a category with the lowest supply value and items traded in less than half of the hours; categories where fewer than half of the items have GGG data use the provider volume or listing count. The GGG card in the server info shows how many traded items are matched to a price line; ids missing in the item table call for `pnpm ggg:item-map`. The footer names the GGG Currency Exchange as a data source while the recording is on.

Gold fees: a coin icon next to prices (dashboard and market table) and in the arbitrage loops shows the Currency Exchange gold fee on hover. The per-unit fees come from poe2db (`pnpm ggg:gold-fees`, refreshed per patch), because GGG's API does not publish them. The game charges per unit of the bought item ("I Want"): amount × fee per unit. Neither the given item nor the offered rate changes the fee. Checked in the game on 2027-01-01 with Exalted, Chaos and Augmentation orbs; the order window showed the fee, no order was placed.

The dashboard card **Value stable** (hideable, hidden while the GGG recording is off or for unrecorded leagues) lists the five items of all categories that kept their value best over the last 72 recorded hours:

- **Measure:** the largest fall from a previous high. Prices are medians of the hourly volume weighted averages per 4 hours, always in Divine Orbs regardless of the selected target. Exalted Orbs lose value over a league, so measured in them almost everything looks stable.
- **Filter:** traded in at least 90 % of the hours and at least the median turnover of all such items. Uniques and tracked items are not traded on the exchange and never appear.
- **"rising" / "calm":** calm means a change of at most 10 % over the window. Rising items kept their value too, but can fall back.
- **Limits:** a look back, not a forecast. In a check against the first 11 days of one league the top five typically fell 12 % from a high within the next 48 hours, all items passing the filter 30 %. That is a small sample from one early league phase. The spread between buying and selling and the gold fee are not included.

The portfolio uses the same evaluation for a **warning**: positions at least 25 % below their high of the last 72 recorded hours get a notice in their row, from 50 % on a warning and a summary above the chart. Only a price that held for 8 hours counts as a high, single mispriced trades do not. In a check against the first 11 days of one league 56 % of the items more than 50 % below their high lost at least another 10 % within 48 hours, near the high 30 %. For items with a turnover below the median it was the other way round, they tended to recover, so those are listed as not checked instead of being rated. Uniques and tracked items have no exchange trades and are never checked.

The experimental page `/arbitrage` (a tab of the market views, hidden while the GGG recording is off) first shows the loop between the three main currencies at the average rates of the last completed hour (amount and start currency adjustable, both directions): it is typically several percent "profitable" in one direction and lossy in the other for days, which shows how far hourly averages are from executable bid/ask prices (the exchange only publishes volumes and min/max order ratios). The item table then compares, per item, the direct rate against a selectable base currency (Exalted, Divine, Chaos) with the detour over the other main currencies. Because almost all items share the same bias, it ranks by the *notability* (distance of the deviation from the median of the filtered rows on the same detour, signed in loop direction: positive/green = the loop pays more than usual, negative/red = less) and shows its history over the last 6 windows. The window decides about filters, notability and the direction of the loop; the example loop itself is valued at the last completed hour (the window average, marked as such, when one of the ways had no trades in it), so it can end in a loss when the difference has turned. Below each loop stands the limit, the worst purchase rate (at least n items, or a maximum price per item when the loop buys less than one) that still returns the start amount, to compare with the offers in the game; a warning marks rows whose last hour differs from the window average by more than 10 %. GGG publishes completed hours only, so there are no live rates. "Plausible trades only" (on by default, URL `plausible=0`) hides loops that probably cannot be repeated and names the reasons: nothing on offer where the loop buys (the trades on that way were then sales to low bids), no bids where it sells, fewer than 3 units traded on a way in the window (`minUnits`), a way used in fewer than 12 of the last 24 hours (`minHours`), or a newest rate a factor of 1.5 away from its 24 h median. Switched off, those rows stay visible with a warning. The signal bars between the steps compare each amount (at least one whole item) with one hour of trades on that way; clicking a loop shows traded volume, supply or bids and trading hours per step; clicking a name there copies it for the search on the in-game exchange. All loops are shown in whole units because the exchange trades nothing else: every trade is rounded down, the start is lowered to what the result needs, and units the next trade does not need are named as left over and not counted. "Exact values" (`exact=1`) adds the amounts, rates and results with fractions and the difference. In the detail row a visitor can step to the next smaller or larger fitting amount, type one, and replace the average rate of each trade with the rate seen in the game; these changes only apply to that loop and are gone after a reload. The loops between the three main currencies above the table work the same way, with one fitting amount per direction. Window (1–24 h, default 3 h), detour, minimum volume and price, maximum ratio span (default 2; it grows with the window length, 0 = off), notability limit, example amount (or "Auto", the default, off with `auto=0`: per item the smallest start amount whose loop loses at most 2 percentage points to whole units, else the best one found), maximum gold fee per cycle, sort (also by lowest gold cost or by profit per 10,000 gold) and a simple/detail view are configurable and kept in the URL. The "Gold" column shows the estimated gold fee of the example cycle and the paper profit per 10,000 gold, which does not depend on the example amount.

- **Server info:** tab **Database** shows the settings, the size of the stored pair data (JSON payload without database overhead, per league with a projection to the retention window) and the loading progress; tab **Scheduler** shows the last run, the countdown to the next one and the same progress. Per league the state is *no data yet*, *loading* (stored hours of the expected hours since the first stored hour, with a rough remaining time from the last run's speed) or *complete*; a running run shows the hour it is loading. The page refreshes every 10 s while a run or a backfill is going on. Tab **Rate limits** lists `web.poecdn.com` as a scheduler-only host (no visitor budget) and counts its requests as a separate series in the activity chart.

- **Day rollups:** after every run the task folds each completed UTC day into one row per item with totals per partner (`ggg_exchange_item_days`, a few MB per league over the retention), so long ranges read a few small rows instead of parsing every hour.
- **What is stored:** per recorded league and hour the pairs of the in-game exchange with traded volume, lowest/highest ratio and lowest/highest order book stock for both sides (`ggg_exchange_hours`, item ids compacted via `ggg_exchange_items`). `POE2_GGG_EXCHANGE_PAIRS` picks the pairs: `reference` (default; traded pairs with Divine, Exalted or Chaos, which cover almost every exchange item), `traded` (every traded pair) or `all` (also pairs that only had open orders). Rough size per league at 125 days retention: `reference` ~180 MB, `traded` ~300 MB, `all` ~450 MB.
- **Schedule:** the task `snapshot:ggg-exchange` runs 5 minutes after every full hour (`POE2_GGG_EXCHANGE_AVAILABILITY_DELAY_MINUTES`) and stores every published hour after the newest stored one. The running hour is never requested (GGG answers 404 and counts 4xx against its invalid request threshold). Requests share the per-host limiter of `server/utils/upstreamFetch.ts` with scheduler priority.
- **Backfill:** on the first run per league (`POE2_GGG_EXCHANGE_BACKFILL`, default on) the league start is found by binary search (~12 requests) and its history is loaded from there, bounded by `POE2_SNAPSHOT_RETENTION_DAYS`, in chunks of `POE2_GGG_EXCHANGE_MAX_HOURS_PER_RUN` hours. Every hour is ~1–4 MB (all leagues in one response), so a league month is roughly 2 GB of download spread over a few hours. The GGG history reaches back to the PoE2 launch (2024-12-06).
- **Missing snapshots:** the stored hours also fill gaps in the snapshot history (`POE2_GGG_EXCHANGE_FILL_SNAPSHOTS`, default on, only with poe.ninja), see [Database](database.md#filling-missing-snapshots).
- **Retention:** like snapshots (`POE2_SNAPSHOT_RETENTION_DAYS`); leagues that are no longer recorded are removed 7 days after their newest hour.
- **Recorded leagues:** the same as for snapshots (`POE2_SNAPSHOT_LEAGUES`, else the current league).
- **Item names:** GGG only sends metadata ids; `shared/data/gggItems.json` (`pnpm ggg:item-map`, see [Development](development.md#ggg-item-map)) maps them to names.
- `pnpm db:export`/`db:import` and the SQLite → PostgreSQL import do not carry GGG exchange hours; the backfill loads them again.
- `/metrics`: `poe2_dash_ggg_exchange_hours` and `poe2_dash_ggg_exchange_latest_hour_timestamp_seconds` per league, plus the scheduler run gauges with `task="snapshot:ggg-exchange"`.

## Item icons

- **Exchange items:** poe.ninja refuses its pictures on other websites (HTTP 403 for cross-site requests of a browser, noticed in December 2026). Its icon addresses are still stored, but only tell which icon is meant: the file name is the picture's name in the game, and `shared/data/gggItems.json` has the path for it. The browser asks this server (`/api/item-art`), which loads the picture from the community [RePoE](https://repoe-fork.github.io/poe2/) export.
- **Loaded once:** pictures are stored in the folder `item-art` next to the database (about 5 kB each, a few MB in total), so RePoE is asked once per picture and never sees visitors. The folder can be deleted at any time, for example when a patch changed a picture. When it is not writable, pictures are only kept in memory.
- **Uniques, Precursor Tablets and tracked items:** directly from GGG's CDN (`web.poecdn.com`), like the trade website shows them. poe2scout's icon addresses are used as they are.
- **No picture:** items that are new in the game show a neutral icon until `gggItems.json` knows them (updated weekly by a workflow, see [Development](development.md#ggg-item-map)).
- **Rights:** the pictures belong to Grinding Gear Games; they are neither part of this repository nor of the Docker image.

## Wiki links

The page of an item links to its page in the community [Path of Exile 2 Wiki](https://www.poe2wiki.net/), an independent project.

- **Address:** built from the English item name (`itemWikiUrl` in `app/utils/itemWiki.ts`); nobody asks the wiki for it, neither the server nor the browser. Checked on 2027-01-02 against the wiki with 1,252 names of all categories: every page exists.
- **Exceptions:** uncut gems share one page for all levels, and `Simulacrum` leads to the map fragment instead of the area. Another name that belongs to something else in the wiki goes into `WIKI_TITLES`.
- **Without a link:** tracked items, because their names are chosen freely. An item that is new in the game can lead to an empty page until somebody writes it.
- **Only links:** the texts of the wiki are licensed under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/) (attribution, non-commercial, share alike) and are not shown or stored here.

## Caching & rate-limit strategy

poe.ninja limit: **~12 requests / 5 minutes**. This is treated as the main constraint for everything that is not calculated from GGG data.

1. **Client never calls poe.ninja, poe2scout or the GGG exchange API**. All requests go to Nuxt server routes (`/api/*`).
2. **Server response cache**:
   - leagues: 6h (`POE2_CACHE_LEAGUES_MINUTES`), SWR, per provider (`server/utils/leagues.ts`); an empty or failed answer keeps the previous list and is requested again after 10 minutes
   - exchange (`defineCachedEventHandler`): `maxAge = 10min` (`POE2_CACHE_EXCHANGE_MINUTES`), SWR for at most one hour, key `exchange:${provider}:${league}:${type}`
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
5. **Snapshots are conservative**: GGG priced categories need no provider request at all. For the others real `/api/exchange` upstream fetches record an interval-bucketed snapshot without extra calls, and the scheduled task covers the configured pairs (see [Database & snapshot history](database.md)).

For a step-by-step description of which user action triggers which request, see [Data flow](data-flow.md).
