# Deployment

The dashboard is published as a Docker image on the GitHub Container Registry: `ghcr.io/borstihd/poe2-currency-dash` (tags `latest`, `<major>`, `<major>.<minor>`, `<full version>`).

## Docker Compose

The quickest start is the documented example [`docker-compose.example.yml`](../docker-compose.example.yml). It lists every environment variable with its default and marks each one as `[recommended]` or `[optional]`; none is strictly required:

```bash
cp docker-compose.example.yml docker-compose.yml   # adjust values; docker-compose.yml is git-ignored
docker compose up -d
```

Minimal setup: mount a persistent volume and set `POE2_DATABASE_PATH` to a file inside it, for example:

```yaml
services:
  dashboard:
    image: ghcr.io/borstihd/poe2-currency-dash:latest
    ports:
      - "3000:3000"
    environment:
      POE2_DATABASE_PATH: /data/snapshots.sqlite
      POE2_SNAPSHOT_LEAGUES: Standard
      POE2_SNAPSHOT_TYPES: Currency
      POE2_SNAPSHOT_INTERVAL_MINUTES: 60
      POE2_SNAPSHOT_RETENTION_DAYS: 90
      POE2_TRADE_ITEMS_CONFIG: /data/tracked-items.json
    volumes:
      - snapshot-data:/data

volumes:
  snapshot-data:
```

The image runs as the non-root `node` user (uid/gid 1000) and declares a `HEALTHCHECK` against `/api/config`. Named volumes inherit the correct ownership automatically. For a bind mount (e.g. `./data:/data`), make the host directory writable for uid 1000 (`sudo chown -R 1000:1000 ./data`); the same applies to volumes created by older images that ran as root.

The app uses Node's built-in `node:sqlite` with Drizzle ORM; no native SQLite build step is required. Use a Node 22.5+ runtime image (the included Dockerfile uses Node 26).

## Updates

The **Server info** page shows whether a newer release exists and links to its release notes. To update a Docker Compose deployment, load the new image and recreate the container; database migrations run on start:

```bash
docker compose pull && docker compose up -d
```

This only brings a new version when the image tag moves along (`latest`, `<major>`, `<major>.<minor>`). With a full version in the compose file, change it first. A backup of the volume before an update is a good idea.

The server asks the GitHub API for the latest release when somebody opens the page, at most every 6 hours (30 minutes after a failure). The request carries the app name and version, never `POE2_CONTACT`; visitors' browsers do not contact GitHub. `POE2_UPDATE_CHECK_ENABLED=false` switches it off. Nothing is installed automatically.

## Public deployments

- Set `POE2_TRUST_PROXY=true` when running behind a reverse proxy that appends the client IP to `X-Forwarded-For` (otherwise all users share the history rate limit of the proxy IP). With several proxies in a chain (e.g. CDN + nginx) set the number of proxies instead, e.g. `2`. Only the entries added by those proxies are used, so clients cannot spoof their IP with their own header. Leave it `false` when the app is exposed directly.
- Scheduled snapshots keep a reserved share of the exchange provider budget: user-triggered upstream fetches are capped by `POE2_UPSTREAM_INTERACTIVE_REQUEST_LIMIT` (default 8 per 5 minutes per host) and queue behind scheduler requests. Lower it (or set `0` for scheduler-only upstream access) if heavy public traffic still delays snapshots; configure the categories that matter in `POE2_SNAPSHOT_TYPES`.
- Every response carries basic security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, CSP `base-uri`, `object-src` and `frame-ancestors`). Framing is limited to the same origin by default; set `POE2_SECURITY_FRAME_ANCESTORS` (`none`, `*`, or origins like `self https://home.example.com`) to embed the dashboard elsewhere.
- Serve the dashboard over `https` and turn on [HSTS](#hsts) in the reverse proxy, especially with a login. The app does not send this header itself.
- Set `POE2_SERVER_INFO_ENABLED=false` to hide the Server info page and `/api/server-info` (config file names, scheduler errors; the folders are only shown to signed-in admins); both return 404 and the links are hidden. When enabled, scheduler error texts are redacted (URL credentials, secret-like values, query strings) and shortened. To keep it for yourself instead, set `POE2_SERVER_INFO_ACCESS=admin` and configure a [login](authentication.md).
- Use the [OIDC login](authentication.md#oidc) for the admin area. The admin password (`POE2_ADMIN_PASSWORD`) is meant for private use.

### HSTS

With the header `Strict-Transport-Security` a browser only opens the address over `https` after the first visit, even when someone types `http://` or follows such a link. This keeps others in the same network from intercepting the unencrypted request at the start of later visits, which a redirect from `http` to `https` alone does not prevent. The app does not know whether its address is always reachable over `https`, so the header belongs in the reverse proxy that holds the certificate:

```nginx
# nginx, in the server block for https
add_header Strict-Transport-Security "max-age=86400" always;
```

```caddyfile
# Caddy, in the block of the site
header Strict-Transport-Security "max-age=86400"
```

- **Start with one day** (`86400` seconds). When everything works, raise it to a year (`31536000`).
- **There is no quick way back:** browsers stick to `https` until the time is over and do not let visitors skip certificate errors. `max-age=0` ends it, but only for browsers that open the site over working `https` again.
- **`includeSubDomains`** also covers every subdomain of the address. Only add it when all of them have `https`.
- **nginx:** a `location` with an `add_header` of its own does not inherit the one above, repeat it there.

Check it with `curl -sI https://poe2.example.com | grep -i strict-transport`.

### Compression

The server sends pages, JSON, scripts and styles compressed (scripts and styles also with Brotli), so a reverse proxy does not have to. Compression in the proxy does no harm, it leaves answers alone that are already compressed. The login and the admin area are sent uncompressed on purpose, because the size of a compressed answer can give away protected content; exclude `/admin`, `/login`, `/api/admin` and `/api/auth` in the proxy, too, if it compresses.

## Mini view and app install

`/mini` shows a compact rate list without header or footer, meant for a second screen, a phone or an OBS browser source. Open it from the dashboard (icon in the currency picker) or the watchlist (**Mini view** button); the link carries the current selection. Query parameters:

| Parameter | Example | Meaning |
| --- | --- | --- |
| `items` | `Currency:divine,Runes:rune-id` | Entries as `Category:id` (same limits as the watchlist: 30 entries, 6 categories) |
| `watchlist` | `1` | Show the watchlist stored in this browser instead of `items` |
| `league` | `Standard` | League; default: the dashboard league of this browser or the current league |
| `target` | `chaos` | Target currency; `divine`, `exalted`, `chaos` work for every category, other ids only within their category |
| `range` | `1h` | Change range (`1h`, `6h`, `24h`, `3d`, `7d`, `30d`, `90d`, `all`; default `7d`). `1h`/`6h` compare the latest snapshot with the one at the range start, at least with the previous snapshot |
| `invert` | `1` | Show items per 1 target instead of the target rate |
| `bg` | `transparent` | Transparent background with text shadow (OBS overlay) |

Hovering the view shows small buttons in the top right corner: pick the change range (updates `range` in the URL), switch between solid and transparent background (updates `bg` in the URL) and copy the current link, e.g. to paste it into OBS. They stay hidden while the mouse is elsewhere, so they never show up in an OBS capture.

The view refetches prices every `POE2_CACHE_EXCHANGE_MINUTES` (at least once per minute), so it never causes more upstream requests than the server cache allows. An OBS browser source with `watchlist=1` has its own browser storage; use `items` there. OBS loads the page directly, so `POE2_SECURITY_FRAME_ANCESTORS` only matters when you embed the dashboard in an `<iframe>` of another site (e.g. a home dashboard).

The app ships a web app manifest and icons, so browsers offer to install it as an app (desktop/Android; iOS via "Add to Home Screen"). There is intentionally no service worker: prices always come fresh from the server, nothing is cached offline. Manifest paths are relative, so installs also work below a base path (`NUXT_APP_BASE_URL`, e.g. the GitHub Pages demo).

## Prometheus metrics

`POE2_METRICS_ENABLED=true` serves Prometheus metrics (text format) at `/metrics`. Set `POE2_METRICS_TOKEN` when the endpoint is reachable from outside; scrapers then have to send `Authorization: Bearer <token>` (otherwise 401). Disabled, `/metrics` returns 404.

```yaml
scrape_configs:
  - job_name: poe2-currency-dash
    scrape_interval: 60s
    metrics_path: /metrics
    authorization:
      credentials: <POE2_METRICS_TOKEN>
    static_configs:
      - targets: ['poe2-dash:3000']
```

| Metric | Meaning |
|---|---|
| `poe2_dash_info{version,provider,database}` | Always 1; build and config info. |
| `poe2_dash_scheduler_last_run_timestamp_seconds{task}`, `…_duration_seconds`, `…_status{task,status}` | Latest run of `snapshot:exchange` / `snapshot:trade-items` / `snapshot:ggg-exchange`. |
| `poe2_dash_ggg_exchange_hours{league}`, `poe2_dash_ggg_exchange_latest_hour_timestamp_seconds{league}` | Stored GGG exchange hours and the newest one. |
| `poe2_dash_scheduler_query_success{task,league,query}` | 1/0 per league × category (or tracked profile) in the latest run. |
| `poe2_dash_scheduler_retry_queue_entries{task}` | Queued retries. |
| `poe2_dash_snapshots{league,type}`, `poe2_dash_snapshot_age_seconds{league,type}` | Stored snapshots (including ones calculated from GGG hours) and age of the newest one taken at the time (not calculated afterwards), good for "history stopped" alerts. |
| `poe2_dash_database_size_bytes` | Database size: SQLite file + WAL, PostgreSQL `pg_database_size` of the whole database. |
| `poe2_dash_upstream_requests_total{host,priority,result}`, `…_rate_limited_total{host}`, `…_rejected_total{host}` | Provider requests (`2xx`, `4xx`, `429`, `error`, …), 429 responses, user requests rejected for lack of a free slot. |
| `poe2_dash_upstream_wait_seconds_sum/_count{host,priority}`, `…_queue_length{host}`, `…_cooldown_seconds{host}` | Queue wait, current queue and 429 cooldown per provider host. |
| `poe2_dash_trade_requests_total{kind,result}`, `poe2_dash_trade_cooldown_seconds` | GGG Trade requests and current rate-limit cooldown. |
| `poe2_dash_alert_deliveries_total{channel_type,result}`, `poe2_dash_alerts_active` | Alert notifications and rules whose condition currently holds. |
| `poe2_dash_history_cache_total{result}` | `/api/history` requests served from the in-memory cache (`hit`) or the database (`miss`). |
| `poe2_dash_exchange_requests_total` | `/api/exchange` requests (without tracked items), cached or not. |
| `poe2_dash_exchange_upstream_fetches_total` | `/api/exchange` responses fetched from the provider (cache miss or revalidation); hit rate = 1 − fetches / requests. |
| `poe2_dash_process_uptime_seconds`, `poe2_dash_process_resident_memory_bytes`, `poe2_dash_metrics_collect_errors` | Process stats; failed metric sources in this scrape. |

Counters reset on restart. Labels never contain URLs or error texts, and every metric is capped at 200 label combinations.

## PostgreSQL instead of SQLite

SQLite is the default and needs no setup. To use PostgreSQL instead, set one variable:

```yaml
environment:
  POE2_DATABASE_URL: postgres://poe2:secret@postgres:5432/poe2   # append ?sslmode=require for TLS
```

Tables are created and migrated automatically on start; leave the variable empty to go back to SQLite. [`docker-compose.postgres.example.yml`](../docker-compose.postgres.example.yml) is a ready-to-use setup with a `postgres:17` service, healthcheck and volumes:

```bash
cp docker-compose.postgres.example.yml docker-compose.yml
echo "POSTGRES_PASSWORD=<a long random password>" > .env   # URL-safe characters only
docker compose up -d
```

**Switching an existing SQLite deployment:** keep the `/data` volume, add the postgres service and `POE2_DATABASE_URL`, and set `POE2_DATABASE_IMPORT_SQLITE: "true"`. On the next start the dashboard copies the SQLite history (`POE2_DATABASE_PATH`, default `/data/snapshots.sqlite`) into PostgreSQL in one transaction, records the import in the database so later starts skip it, keeps PostgreSQL rows that already exist, and leaves the SQLite file untouched as a backup. Without the variable it only logs a hint when such a file has data (`"false"` silences it). If the import fails, the app does not start, so nothing is half-migrated. Alternatively use `pnpm db:export` / `pnpm db:import --url …` from a checkout (see [Database](database.md#export--import-server-transfer)). Keep the `/data` volume: it also stores `tracked-items.json`. Run only one dashboard instance per database, because every instance runs its own snapshot scheduler.
