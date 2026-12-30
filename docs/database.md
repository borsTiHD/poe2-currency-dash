# Database & snapshot history

## Why own history?

poe.ninja and poe2scout only provide a trend over roughly **7 days** with one point per day, no arbitrary historical ranges. For all time ranges with more detail (`24h` to `all`), the app collects its own snapshots.

## How snapshots are collected

- Snapshots are stored via Drizzle ORM (`server/utils/db.ts`) in the built-in SQLite database at `POE2_DATABASE_PATH` or `.data/snapshots.sqlite`, or in PostgreSQL when `POE2_DATABASE_URL=postgres://…` is set (see [Deployment](deployment.md#postgresql-instead-of-sqlite)).
- Only **recorded pairs** get history: `POE2_SNAPSHOT_LEAGUES` × `POE2_SNAPSHOT_TYPES` (plus `TrackedItems` with trade enabled). Real `/api/exchange` upstream fetches (cache miss / SWR revalidation) of those pairs also record interval-bucketed snapshots without extra upstream calls; other leagues and categories are live-only. The UI marks recorded leagues/categories with a database icon in the selectors, disables own-snapshot ranges for the rest and explains why in the data source hint.
- The scheduler deletes snapshots older than the retention for every pair and removes pairs that are no longer recorded 7 days after their last snapshot (see [Data flow](data-flow.md#retention--growth)).
- The Nitro task `snapshot:exchange` is a backstop for configured pairs and runs every `POE2_SNAPSHOT_INTERVAL_MINUTES` minutes (default 60, see `server/plugins/snapshotScheduler.ts`):
  - `POE2_SNAPSHOT_LEAGUES="Standard,Hardcore"` (empty = current non-hardcore league)
  - `POE2_SNAPSHOT_TYPES="Currency,Fragments"`
  - `POE2_SNAPSHOT_INTERVAL_MINUTES=60` (e.g. `30` for half-hourly)
  - `POE2_SNAPSHOT_RETENTION_DAYS=125` (per league+type; e.g. `90`)
  - Categories priced from [GGG data](data-providers.md#prices-from-ggg-data) need no provider request per run, only the others count against the provider limit; `/server-info` shows the budget.
  - Expected database size per configuration and when to switch to PostgreSQL: [Database size & performance](database-size.md).
- Non-Currency snapshots also include the Divine/Exalted/Chaos reference rates (`core.rates`) so category items can be converted historically.
- Failed scheduler queries (exchange categories and tracked trade profiles) are kept in a bounded, deduplicated retry queue (`scheduler_retry_queue`). Retry delays respect provider `Retry-After`/rate-limit timeouts and otherwise use exponential backoff; a query is retried at most a few times before its configured interval ends. Entries expire at the interval deadline—the next regular scheduler run tries the configured queries again. Pending retries and failed attempts are shown on the **Server info** page.
- Changing `POE2_SNAPSHOT_INTERVAL_MINUTES` does not delete existing rows: old and new cadences coexist (for example 30-min history followed by hourly snapshots).

## Filling missing snapshots

While the server is off (or before its first snapshot) no snapshots are taken. The recorded [GGG Currency Exchange](data-providers.md#ggg-currency-exchange) hours cover that time too, because they are loaded afterwards back to the league start. After every caught-up GGG run the server calculates the missing snapshots from them (`server/utils/snapshotGapFill.ts`):

- **Method:** the same as for the [current prices](data-providers.md#prices-from-ggg-data) while those are calculated from GGG data, with the hours up to the time of the snapshot. Rows that were calculated earlier are kept as they are.
- **Method with provider prices** (`POE2_GGG_EXCHANGE_PRICES=false`): the one poe.ninja uses, found by comparison, it is not documented there: per item only the pair with Divine, Exalted or Chaos Orbs in which most units of the item were traded, volume weighted over 6 hours and converted into Divine Orbs. The 6 hours end one hour before the snapshot, like the prices poe.ninja publishes. In a check over one week of one league 99.8 % of about 43,000 stored poe.ninja prices were within 1 %, and the volumes matched as well. poe.ninja can change its method at any time.
- **What is filled:** completed snapshot intervals without any snapshot, for the recorded leagues and categories, back to the first recorded GGG hour (within the retention). With an interval below 60 minutes there is one calculated snapshot per hour.
- **What is not:** uniques, tracked items and Precursor Tablets (not covered by the exchange data), items that were not traded in the 6 hours, and everything while `POE2_EXCHANGE_PROVIDER` is not `poe.ninja` (not compared with poe2scout).
- **Recorded snapshots win:** snapshots taken at the time (from the provider or from the newest GGG hours) are never overwritten, and they replace calculated ones. Snapshots calculated afterwards never trigger alerts.
- **Marking:** rows calculated afterwards have `source = 'ggg'`. The chart tooltip and the data source hint name them, **Server info → Database** shows their number.
- **Switching off:** `POE2_GGG_EXCHANGE_FILL_SNAPSHOTS=false` stops the filling and removes the calculated snapshots with the next hourly GGG run. Switched on again, they are rebuilt from the stored hours. With `POE2_GGG_EXCHANGE_ENABLED=false` no GGG run takes place, so existing calculated snapshots stay until the retention removes them.

## Storage format

- `rates` stores raw `primaryValue` per currency id (reference-unit agnostic for cross-rates).
- SQLite stores `rates` and `volumes` as binary JSONB (about 4× faster to read single items from than JSON text); the migration `snapshots_jsonb` converts existing rows on startup. To look at them in the `sqlite3` CLI use `SELECT json(rates) FROM snapshots`. PostgreSQL uses `jsonb` columns.
- `volumes` stores each line's `volumePrimaryValue` from the provider or from the GGG hours (null for categories/providers without volume data), so historical volume accrues over time. poe.ninja and poe2scout expose no volume history; for GGG priced categories the filled gaps carry volumes too.
- Rows older than `POE2_SNAPSHOT_RETENTION_DAYS` are pruned per league/type on new snapshot writes. Retention is time-based, so it stays independent of the snapshot interval.
- Tables: `snapshots (league, type, t, rates, volumes, source)` and `tracked_item_quotes (league, profile_id, updated_at, price, listing_count, sample_count, total_matches, icon)`, `item_catalog (league, type, id, name, image, category, base_type, listing_count, updated_at)` (display labels for the snapshot-only market table, upserted with every stored exchange/tracked items snapshot and pruned with the snapshot retention), the [GGG exchange](data-providers.md#ggg-currency-exchange) tables `ggg_exchange_hours`, `ggg_exchange_items` and `ggg_exchange_item_days`, plus scheduler diagnostics/retry tables.

## Reading history

- `/api/history` converts stored rates to the requested target at read time (see [API](api.md#app-http-endpoints)).
- Long ranges are aggregated into OHLC buckets. Comparison charts draw close lines with min/max bands and name the lowest and highest price of an interval in the tooltip; the detail page can switch between Line and Candles and shows a bar chart of the percent change per interval below the price chart.
- All ranges, including **7 days**, come from own snapshots (enabled only when snapshots exist).
- When own snapshots do not cover the last 7 days, the **7 days** range falls back to the provider sparkline (globe icon, one point per day). That is the case for leagues and categories that are not recorded, when recording started less than 7 days ago, and when a gap is longer than a day; up to 6 hours (or two snapshot intervals) may be missing at the start and end. Snapshots calculated from GGG data count as covered. The server checks this per league and category (`server/utils/weekCoverage.ts`, `recording.weekCovered` in `/api/config`, cached for 5 minutes).

## Cross-rate calculation

`primaryValue` is the value of 1 unit of an item in the endpoint's reference/primary denomination (same reference for all lines in a response). To display a price in a chosen target currency:

```text
price(coin in target) = primaryValue(coin) / primaryValue(target)
```

This also works when values are < 1 because both sides share the same reference unit; the ratio cancels the unit out. The same formula is used for sparkline points and snapshot history points (`app/utils/rates.ts`, `server/utils/snapshotStore.ts`).

## Migrations

Schema migrations live in `server/database/sqlite/migrations` and `server/database/postgres/migrations` and are applied automatically on startup (`pnpm db:migrate` remains available for manual runs). New schema changes are appended with `pnpm db:generate` instead of replacing existing migration files, so databases created from the current pre-release baseline migrate forward automatically. Legacy databases from the earlier pre-cleanup migration chain must be moved with `pnpm db:export` / `pnpm db:import`.

## Export & import (server transfer)

Snapshot databases can be moved between servers, into a clean current-schema database, or from SQLite to PostgreSQL with the standalone export/import scripts:

```bash
# Export any old or current SQLite database to portable JSON
pnpm db:export --db .data/snapshots-old.sqlite --out .data/snapshots-export.json

# Import into a fresh database (or an already current-schema database for idempotent upserts)
pnpm db:import --in .data/snapshots-export.json --db .data/snapshots.sqlite

# Or import into PostgreSQL (empty database or one already managed by this app)
pnpm db:import --in .data/snapshots-export.json --url postgres://poe2:secret@localhost:5432/poe2
```

- Source/target: `--db <sqlite-path>` or `--url <postgres-url>`; without either, `POE2_DATABASE_URL` is used if set, else `POE2_DATABASE_PATH` or `.data/snapshots.sqlite`. Export writes `.data/snapshots-export.json` and import reads it when omitted.
- The exporter reads snapshots (including databases from before the `volumes` column existed) and `tracked_item_quotes` (falling back to the legacy `tracked_base_quotes` table). Obsolete `TrackedBases` snapshot rows are skipped with a warning because the current app only uses `TrackedItems`.
- The importer validates the export, initializes a new database with the current Drizzle migrations, and upserts rows in a transaction. It refuses to import into non-empty databases with an old/incompatible migration history; import into a new file instead, then point the server or Docker volume at it. Calculated snapshots keep their mark and never replace provider snapshots of the target.
- The JSON export contains only database data (snapshots, volumes, tracked item quotes; no item icons and no `item_catalog`, both reappear with the next scheduler runs). Copy your `tracked-items.json` config separately when moving to another server.

## Demo history

The dashboard and detail page expose a **Demo history** switch (hide it via `POE2_DEMO_ENABLED=false`). The synthetic history is generated entirely in the browser, so it causes no server load and no extra requests.

- 120 days of hourly synthetic points per requested currency, anchored to the current prices of the loaded exchange data, so the newest point matches the live price.
- The random seed is kept per browser session (`sessionStorage`), the switch state in `localStorage` (`poe2-dashboard:demo-mode`).
- Live exchange data and all scheduled snapshot writes stay real; only the history shown in that browser is synthetic.

For the server-less static demo build see [Development → Static demo](development.md#static-demo-github-pages).
