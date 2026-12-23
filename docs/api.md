# API & interfaces

## App HTTP endpoints

The frontend only talks to these local routes.

- `GET /api/config` – public feature flags (`demoEnabled`, `tradeEnabled`, `tradeSearchEnabled`, `exchangeProvider`, `serverInfoEnabled`, `exchangeCacheMinutes` (exchange cache duration, used as the mini view refresh interval), trade price settings, `recording` = the league × category pairs with own snapshot history: `leagues` (configured or the automatically chosen current league, `null` while unknown), `types` (`POE2_SNAPSHOT_TYPES` plus `TrackedItems` when trade is on), `autoLeague`, `intervalMinutes`).
- `GET /api/leagues` – league list from the configured provider (cached 6h SWR); `isCurrent` is merged from poe2scout.
- `GET /api/exchange?league={league}&type={type}` – normalized exchange overview (cached 10min SWR per league+type).
  - Currency-market types use the exchange overview, unique types (`UniqueWeapons`, `UniqueArmours`, `UniqueAccessories`, `UniqueFlasks`, `UniqueCharms`, `UniqueJewels`, `UniqueSanctumRelics`, `UniqueTablets`, `PrecursorTablets`) the stash item overview; both are normalized to the same line/core shape.
  - `type=TrackedItems` is served locally from stored tracked-item quotes/snapshots and the tracked-items config (no upstream call).
  - `league` must be a known league; `type` is validated against the supported PoE2 types.
- `GET /api/history?league={league}&type={type}&target={target}&ids={ids}&since={epochMs}&metaOnly=1&resolution=raw|auto|{minutes}` – local snapshot history.
  - `ids` is required (max 100) unless `metaOnly=1`; only the requested ids and the target are read from the database.
  - `since` limits the window, `metaOnly=1` returns only count/bounds. `since` is moved up to the next snapshot bucket start (snapshots sit on bucket starts, so the same rows are read).
  - Responses are kept in an in-process cache (`server/utils/historyCache.ts`) until the next snapshot of that league/category is stored, at most 10 minutes (bounded to 200 entries / 300k points, entries over 50k points are not cached). Requests within one snapshot bucket therefore share one database read across all users.
  - `resolution` aggregates points into OHLC buckets (`o`/`h`/`l` plus close `v`); `auto` uses raw points up to 3.5 days, 4h up to 45 days, daily up to 400 days, weekly beyond that.
  - Non-Currency categories can use `target=divine|exalted|chaos` for all collected history.
  - Returns `snapshotCount`, `snapshotIntervalMinutes`, the effective `resolutionMinutes` (`null` for raw) and a `volumes` map per id.
  - Rate-limited per client (`POE2_HISTORY_RATE_LIMIT_PER_MINUTE`, 429 + `Retry-After`).
- `GET /api/market?league={league}&range=1h|6h|24h|3d|7d|30d|90d|all` – whole-market view across all tracked categories, built from stored snapshots and the `item_catalog` table only (never calls upstream). Per category: `status` (`ok` = tracked with a snapshot newer than 3 scheduler intervals, `stale`, `empty`, `untracked`; tracked = `POE2_SNAPSHOT_TYPES`, plus `TrackedItems` when trade is enabled), `latestAt`/`startAt`/`itemCount` (start snapshot as for `/api/movers`); `references` holds the typical currency values (divine/exalted/chaos) of each category's start/end snapshot; `items` carry raw `value`/`startValue` (`primaryValue`), `volume` (primary units) and `listingCount` plus catalog labels. Only `ok` categories contribute items; the client converts them into the target. Shares the per-client `/api/history` rate limit.
- `GET /api/ggg-exchange/item?league={league}&type={type}&id={id}&range=24h|3d|7d|30d|90d|all` – recorded GGG Currency Exchange trades of one item (only stored data, never calls upstream). The provider line is matched to the exchange item by id for Divine/Exalted/Chaos and by its unique name otherwise (`shared/data/gggItems.json`). `status`: `ok`, `disabled` (`POE2_GGG_EXCHANGE_ENABLED=false`), `notRecorded`, `unmapped` (no exchange item, e.g. uniques or Precursor Tablets) or `empty`. `volume` holds the traded units of the item per hour (ranges up to 7 days) or per UTC day (`resolution`), `partners` the top 8 items it was traded against with traded volumes, the volume weighted rate (partner units per 1 item), the lowest/highest hourly average rate and `recentRate` (last 24 stored hours). `recent` describes the last 24 stored hours regardless of `range`: `stock` (typical units on offer: median of the hourly order book lows summed over the pairs with Divine/Exalted/Chaos), `tradedHours` of `coveredHours`, and `swing` (typical distance of the hourly average rate from its median in percent, `null` below 6 traded hours). Cached until the next stored exchange hour; shares the per-client `/api/history` rate limit.
- `GET /api/ggg-exchange/volumes?league={league}` – GGG Currency Exchange volume of the last 24 stored hours for every cataloged line of the league that has an exchange item (`units`, traded item units keyed `type:id`; uniques and tracked items excluded), for the market table columns, the market map tile size and the "Liquid only" filter. `stats` holds `stock`, `tradedHours` and `swing` per line (see above), `coveredHours` the stored hours in the window. `status` as for `/api/ggg-exchange/item` (without `unmapped`). Only stored data; cached until the next stored hour; shares the per-client `/api/history` rate limit.
- `GET /api/ggg-exchange/stability?league={league}` – items that fell the least from a previous high in the last 72 stored hours, from the volume weighted trades against the main currencies, measured in Divine Orbs: top 5 `rows` over all categories with `drawdown`, `worstDay` (largest loss within 24 hours, both as positive percent), `change`, `price`, `turnover` (Divine per day), `stock` and `prices` (one per 4 hours), `ranked` (items that passed the filters) and `references` (Exalted and Chaos in Divine, Divine in Chaos). `status` as for `/api/ggg-exchange/volumes`, plus `tooShort` below `minHours` (60) stored hours. Only stored data; cached until the next stored hour; shares the per-client `/api/history` rate limit.
- `GET /api/ggg-exchange/arbitrage?league={league}&base=exalted|divine|chaos&window=1|3|6|12|24` – experimental: per item the direct rate against the base currency vs. the detour over each of the other two main currencies in the newest window (all rates volume weighted from the stored GGG exchange hours), with deviation, volume per leg in the base currency, order ratio span per leg and `history` = the deviation of the last 6 windows (newest first) and `latest` = `direct`/`indirect` of the newest stored hour alone (`null` when one of the two ways had no trades in it) and `legs.direct`/`legs.detour` (units traded in the window, `hours` with trades within the last `statsHours` stored hours, lowest/highest `itemStock` and `currencyStock` on offer in the newest hour, `rateChange` of the newest hourly rate against its 24 h median); plus `reference` = the volume weighted rates between Exalted, Divine and Chaos in the window and `latestReference` = the same for the newest stored hour, and `mainLegs` = the same activity figures per detour currency against the base. Averages, not executable prices. Only stored data; cached until the next stored hour; shares the per-client `/api/history` rate limit.
- `GET /api/movers?league={league}&type={type}&range=1h|6h|24h|3d|7d|30d|90d|all` – raw snapshot rates (`primaryValue` per id) of the first snapshot inside the range (`start`) and of the latest snapshot (`end`) for the movers overview. When the range holds no snapshot older than the latest one (e.g. `1h` at an hourly interval), `start` is the newest snapshot up to one snapshot interval before the range start, so short ranges compare the last two snapshots; both are `null` when no such pair exists. Only two rows are read regardless of the category size; the client converts them into the target currency and ranks the changes. Shares the per-client `/api/history` rate limit.
- `GET /api/tracked-items` – active tracked-item profiles from `tracked-items.json` (empty when trade is disabled).
- `GET /api/trade/search?league={league}&baseType={baseType}&name={name}&rarity={normal|magic|rare|unique|any}&minItemLevel={n}&maxItemLevel={n}&minQuality={n}&corrupted={true|false}` – cached/queued GGG Trade price estimate (estimate plus median/min in Divine/Exalted/Chaos, listing/sample counts, official `tradeUrl`; rate-limit errors still return a pre-built `tradeUrl`). Disabled via `POE2_TRADE_ENABLED=false` or `POE2_TRADE_SEARCH_ENABLED=false`. See [Trade integration](trade.md).
- `GET /api/server-info` (404 when `POE2_SERVER_INFO_ENABLED=false`) – active provider, database dialect and size (`databaseSize`: SQLite file + WAL and VACUUM-reclaimable free pages; PostgreSQL `pg_database_size` of the whole database plus per-table sizes incl. indexes of the app schema), snapshot scheduler settings, feature flags, tracked-items config path/interval, configured profiles, latest scheduler run diagnostics, scheduler timelines and pending retry queue entries. Powers the **Server info** page (`/server-info`).
- `GET /api/server-info/rate-limits` (404 when `POE2_SERVER_INFO_ENABLED=false`, `cache-control: no-store`) – in-memory rate limit state of this server process: per provider host the status (`free`, `busy` = visitor budget used up, `blocked` = 429 cooldown), visitor budget usage and next free slot, queue per priority, last request/429 and totals since start; GGG Trade rules (announced by GGG via `X-Rate-Limit-*` headers, defaults until the first response) with hits in their period and the cooldown; free item search admission (running, started in the last minute); exchange/history cache hit counters; `activity` = requests per minute of the last 60 minutes (`scheduler`, `interactive`, `trade`, `rejected`, `rateLimited`). Contains no client addresses. The server info page polls it every 10 seconds while visible.

## External interfaces used by the server

All upstream requests are made server-side through the rate-limited/backoff-aware fetchers; the browser never calls these APIs directly. The only direct GGG request from the browser happens when a user opens an official Trade link.

**poe.ninja PoE2 Economy API** (`https://poe.ninja/poe2/api/economy`)

- `GET /leagues`
- `GET /exchange/current/overview?league={league}&type={type}` – currency-market categories: `Currency`, `Fragments`, `Abyss`, `UncutGems`, `LineageSupportGems`, `Essences`, `SoulCores`, `Idols`, `Runes`, `Ritual`, `Expedition`, `Delirium`, `Breach`, `Verisium`
- `GET /stash/current/item/overview?league={league}&type={type}` – unique categories: `UniqueWeapons`, `UniqueArmours`, `UniqueAccessories`, `UniqueFlasks`, `UniqueCharms`, `UniqueJewels`, `UniqueSanctumRelics`, `UniqueTablets`, `PrecursorTablets`

**poe2scout API** (`https://api.poe2scout.com`)

- `GET /poe2/Leagues` – leagues and `IsCurrent` flags (also used to merge the current-league flag when poe.ninja is the exchange provider)
- `GET /poe2/Leagues/{league}/Currencies/ByCategory?category={category}&perPage=250&page={page}&dataPoints=8&frequencyHours=24`
- `GET /poe2/Leagues/{league}/Uniques/ByCategory?Category={category}&perPage=250&page={page}&dataPoints=8&frequencyHours=24`
- Category mappings: currency-market types map to their API ids; unique types map `UniqueWeapons → weapon`, `UniqueArmours → armour`, `UniqueAccessories → accessory`, `UniqueFlasks/UniqueCharms → flask`, `UniqueJewels → jewel`, `UniqueSanctumRelics → sanctum`, `UniqueTablets/PrecursorTablets → map`. Non-default categories fetch the `currency` category once to derive Divine/Exalted/Chaos reference rates.

**GGG Trade website API** (`https://www.pathofexile.com/api/trade2`)

- `POST /search/poe2/{league}` – search request (filters such as `type`, `name`, `rarity`, `ilvl`, `quality`, `corrupted`, status; sorted by price ascending)
- `GET /fetch/{listingIds}?query={searchId}&realm=poe2` – fetch sampled listings and prices for up to 10 listing ids
- Browser Trade URLs generated for users:
  - `https://www.pathofexile.com/trade2/search/poe2/{league}/{searchId}` (after a successful search)
  - `https://www.pathofexile.com/trade2/search/poe2/{league}/{gzipBase64UrlQuery}` (pre-built fallback when rate-limited/busy)

## Internal server interfaces

- `ExchangeProvider` (`server/utils/providers/types.ts`, implemented by `poeNinja.ts` and `poe2scout.ts`)
  - `name: 'poe.ninja' | 'poe2scout'`
  - `fetchLeagues(): Promise<PoeLeague[]>`
  - `fetchExchange(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse>`
- Database tables via Drizzle (SQLite or PostgreSQL), see [Database](database.md#storage-format).
- Tracked-item config: `tracked-items.json`, see [Trade integration](trade.md#tracked-items).
