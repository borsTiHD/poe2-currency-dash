# Database size & performance

How big the snapshot database gets, from which size it becomes a problem, and how to check your own instance.

**Short version:** file size alone is rarely the problem for SQLite; it handles tens of gigabytes. What slows this app down first is how much data one history request has to read, and the fact that the built-in SQLite driver (`node:sqlite`) is synchronous: while a query runs, the whole server waits. With the default configuration the snapshots of one league stay in the single-digit megabytes; most of the space goes to the hourly [GGG exchange data](data-providers.md#ggg-currency-exchange), about 180 MB per league once the retention window is full. Even with every category tracked the database stays below 1 GB.

## Checking your instance

The **Server info** page (`/server-info`) shows the database size next to the database type:

- **Current size** with a rating (**Good** / **Watch** / **High**, thresholds below).
- **Snapshot count**, plus for SQLite the share of the WAL file and free space, for PostgreSQL the app's tables and the five largest ones (including indexes).
- **Estimate once the retention window is full**: every league/category is extrapolated with its own snapshot rate to `POE2_SNAPSHOT_RETENTION_DAYS`. Right after a fresh install or after adding categories the database is still growing, so this estimate is the more useful number. It assumes snapshots keep their current size.
- Hints for an unusually large WAL file or a large amount of free space (see [Maintenance](#maintenance)).

For monitoring, `/metrics` exposes `poe2_dash_database_size_bytes` (see [Deployment](deployment.md#prometheus-metrics)).

## What drives the size

Only the configured league × category pairs are recorded (`POE2_SNAPSHOT_LEAGUES` × `POE2_SNAPSHOT_TYPES`, plus `TrackedItems` with trade enabled); browsing other leagues or categories does not add data. One snapshot is stored per league, category and interval (`POE2_SNAPSHOT_INTERVAL_MINUTES`, default 60), holding the price and volume of every item in the category as JSON. Rows older than `POE2_SNAPSHOT_RETENTION_DAYS` (default 125) are deleted.

```text
size ≈ leagues × Σ(snapshot size per category) × retention days × 24 × 60 / interval minutes
```

The hourly GGG exchange data comes on top. It does not depend on the categories or the snapshot interval, only on the recorded leagues, the retention and `POE2_GGG_EXCHANGE_PAIRS` (`reference` ~180 MB, `traded` ~300 MB, `all` ~450 MB per league at 125 days). It is read in small parts, so it does not slow down the charts. `POE2_GGG_EXCHANGE_ENABLED=false` switches it off, together with the prices, filled gaps and views made from it.

Measured snapshot sizes (prices + volumes, one league, roughly; they grow with the number of items in a category):

| Category | per snapshot |
|---|---|
| `TrackedItems` | ~0.2 KB |
| Small categories (`Abyss`, `Expedition`, `UniqueFlasks`, …) | 0.3–0.8 KB |
| `Currency` | ~2 KB |
| `Essences`, `LineageSupportGems`, `UniqueAccessories` | 4–6 KB |
| `UniqueWeapons`, `Runes` | 7.5–9 KB |
| `UniqueArmours` (largest) | ~19 KB |
| all 24 categories together | ~73 KB per hour and league |

Resulting sizes at the default hourly interval and 125-day retention (about 3000 snapshots per league and category):

| Configuration | Snapshots | With GGG data (default) |
|---|---|---|
| `Currency` only (default), 1 league | ~6 MB | ~190 MB |
| `preset:all`, 1 league | ~250–300 MB | ~450 MB |
| `preset:all`, 2 leagues | ~0.5–0.6 GB | ~0.9 GB |
| `preset:all`, 2 leagues, 30-min interval, 365 days | ~3.5 GB | ~4.5 GB |

Indexes and SQLite page overhead are included in these estimates.

## Where it becomes slow

Benchmark of the app's queries on a synthetic SQLite database with all categories, 2 leagues and 125 days of hourly snapshots (570 MB, warm file cache):

| Query | Duration |
|---|---|
| History of `UniqueArmours`, range `all` (3000 snapshots) | ~15 ms |
| History of `UniqueArmours`, range `30d` | ~3 ms |
| History of `Currency`, range `all` | ~7 ms |
| Snapshot count/bounds per category | < 1 ms |
| Market overview (latest + first snapshot of all 24 categories) | < 1 ms |

SQLite stores the snapshot JSON as binary JSONB; with plain JSON text (before the `snapshots_jsonb` migration) the history queries took about four times as long (~58 ms for the first row). In addition, `/api/history` responses are cached in memory until the next snapshot arrives, so repeated views of the same chart (also by other people) do not hit the database again.

The cost of a history request grows with **snapshots per league and category × size of one snapshot**, because the whole JSON of every snapshot in the range has to be read, even if only three items are requested. More leagues make the file bigger, but do not make a single request slower.

Things that matter more than the file size:

1. **Long ranges of large categories.** A shorter interval or longer retention multiplies the snapshots per category. At a 30-minute interval and 365 days, the `UniqueArmours` example above reads ~17,500 snapshots, which takes around 0.1 s per uncached request.
2. **Many visitors at the same time.** The app does most of its work (pages, JSON, compression) in one process on about one CPU core. That core is the limit with both databases, see [How many visitors](#how-many-visitors). `node:sqlite` also blocks the server during a query; long histories are read in small blocks, so other requests wait for a fraction of a second at most.
3. **Storage location.** SQLite on a network share (NFS/SMB) or on a Windows path mounted into WSL/Docker is slow and can have file-locking problems at any size. Use a local disk or Docker volume.
4. **Maintenance.** `VACUUM` temporarily needs about twice the file size in free disk space, and backups/copies take longer. Only noticeable from several GB on.

## How many visitors

Load test with simulated visitors who open the dashboard, detail pages, market table and map, arbitrage and portfolio (all categories, 2 leagues, 125 days, 936 MB as SQLite file). App on two threads of an i7-13700K, 95 % of the page views were faster than:

| Page views per second | SQLite | PostgreSQL on the same two threads | PostgreSQL with its own cores |
|---|---|---|---|
| 10 | 0.2–0.3 s | 0.3 s | 0.2 s |
| 20 | 0.3–0.5 s | 2.6 s | 0.5 s |
| 30 | 0.9–1.1 s | overloaded | 0.9 s |
| 40 | overloaded | overloaded | overloaded |

With a 4.2 GB SQLite file (365 days, 30-minute interval) 10 page views per second took 0.5 s and 20 took 1.6 s.

Somebody who uses the app actively opens a page about every 15 seconds, so 20 page views per second are about 300 active visitors. A small VPS has slower cores: expect a third to half of that, which is an estimate and was not measured. 10,000 visitors a day with 10 page views each are only about one page view per second on average.

PostgreSQL does not raise the limit of one app process. On a small server where both share the cores it lowers it, because the database needs CPU time of its own.

## Rating thresholds

| Rating | SQLite | PostgreSQL | Meaning |
|---|---|---|---|
| **Good** | < 1 GB | < 10 GB | No action needed. |
| **Watch** | 1–5 GB | 10–50 GB | Works, but long histories of large categories become noticeable (SQLite) or disk space/backups need attention (PostgreSQL). |
| **High** | ≥ 5 GB | ≥ 50 GB | Reduce retention or categories, or (SQLite) switch to PostgreSQL if several people use the instance. |

For PostgreSQL the value is `pg_database_size` of the whole database, including data of other applications sharing it.

## Self-assessment

| Your situation | Recommendation |
|---|---|
| Personal use, default categories | SQLite, nothing to do. |
| Personal use or a few friends, `preset:all`, default retention | SQLite is fine (< 1 GB). |
| Shorter interval and/or retention > 180 days with large categories | SQLite still works; expect noticeable load times for `all` ranges of unique categories. Consider dropping categories you do not look at. |
| Public instance, up to about 100 active visitors at the same time (small VPS) or 300 (fast core) | SQLite is fine, see [How many visitors](#how-many-visitors). |
| Database of several GB and many visitors with long ranges | PostgreSQL with its own CPU cores: queries run outside the app process, so slow ones hold up the others less. |
| More visitors than one app process can serve | PostgreSQL alone does not help, the app process is the limit. |
| Several app instances on the same data | PostgreSQL. Never share one SQLite file between processes or containers. |

Switching is described in [Deployment](deployment.md#postgresql-instead-of-sqlite); existing SQLite history can be imported.

## Reducing the size

- Remove categories from `POE2_SNAPSHOT_TYPES` you do not need; unique categories (`UniqueArmours`, `UniqueWeapons`) are the largest.
- Lower `POE2_SNAPSHOT_RETENTION_DAYS`. Old rows are deleted with the next snapshot of each league/category.
- Keep `POE2_SNAPSHOT_INTERVAL_MINUTES` at 60 unless you need finer charts: halving the interval doubles the size.
- Limit `POE2_SNAPSHOT_LEAGUES` to the leagues you follow. This also saves the GGG exchange data of the others. Removed leagues/categories are deleted automatically 7 days after their last snapshot.

## Maintenance

- **Free space (SQLite):** deleted rows leave free pages in the file, which new snapshots reuse. The file only shrinks with `VACUUM`. It is worth it after a large cut (e.g. lower retention or removed categories); the Server info page shows a hint when a large share of the file is free. Stop the server, then run `sqlite3 snapshots.sqlite 'VACUUM;'` on the database file (needs about the file size again as free disk space).
- **WAL file (SQLite):** `snapshots.sqlite-wal` normally stays at a few MB. If it grows very large, something keeps a read transaction open for a long time (e.g. a long export or another process using the same file). It is cleared on the next checkpoint once that reader is gone, at the latest after a restart.
- **PostgreSQL:** autovacuum handles free space; no manual steps are needed.
