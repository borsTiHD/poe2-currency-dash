# PoE2 Currency Dashboard

[![Release](https://img.shields.io/github/v/release/borsTiHD/poe2-currency-dash?sort=semver)](https://github.com/borsTiHD/poe2-currency-dash/releases/latest)
[![CI](https://github.com/borsTiHD/poe2-currency-dash/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/borsTiHD/poe2-currency-dash/actions/workflows/ci.yml)
[![Docker image](https://img.shields.io/badge/docker-ghcr.io-2496ED?logo=docker&logoColor=white)](https://github.com/borsTiHD/poe2-currency-dash/pkgs/container/poe2-currency-dash)
[![Live demo](https://img.shields.io/badge/demo-GitHub%20Pages-222?logo=github)](https://borstihd.github.io/poe2-currency-dash/)
[![License](https://img.shields.io/github/license/borsTiHD/poe2-currency-dash)](LICENSE)
<br>
[![Nuxt](https://img.shields.io/badge/Nuxt-4-00DC82?logo=nuxt&logoColor=white)](https://nuxt.com/)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A522.5-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-only-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Built with AI](https://img.shields.io/badge/built%20with-AI-8A2BE2)](#ai-notice)

Self-hosted dashboard for **Path of Exile 2** currency exchange rates. It calculates prices from the public GGG Currency Exchange data, takes uniques and other leagues from [poe.ninja](https://poe.ninja) or [poe2scout](https://poe2scout.com/), builds its own long-term price history and adds a GGG Trade price check for items.

> [!IMPORTANT]
> <a id="ai-notice"></a>**AI notice:** This project is developed with substantial help from AI coding assistants. Large parts of the code and documentation were written by AI and then reviewed and tested by the maintainer. Please keep that in mind and report anything that looks wrong.

## Features

- **Current exchange rates** for all PoE2 currency markets and unique item categories, shown as cross-rates against any target currency (Divine, Exalted, Chaos or any item of the category)
- **Charts** with zoom/pan, log scale, change in % for comparing items of very different prices, min/max bands, candlesticks with indicators (moving average, Bollinger bands, RSI, volatility), a per-interval change bar chart and a trade volume chart
- **Item search in the header** (`Ctrl`/`⌘`+`K` or `/`): find any item of all recorded categories from every page and open its price page
- **Compare across categories**: currencies, runes, uniques and tracked items together in one chart, with movers of the whole market
- **Own snapshot history** beyond the 7 days of poe.ninja and poe2scout (24h up to "all collected"), stored in SQLite or PostgreSQL; gaps while the server was off are filled from the GGG Currency Exchange data
- **Tracked items** with price estimates from the official GGG Trade site
- **Price check** (`/price-check`): paste an item copied in the game or put together a search from any modifiers and values, adjust it and open it on GGG Trade, with your own connection and limits, or copy it as a search text for vendors and your stash in the game
- **Armoury** (`/armoury`): the whole gear of a character on one page, pasted item by item from the game, with searches on GGG Trade, a comparison with what you wear before you swap or buy, a bench, a wish for every slot, editing items to try out other values, sums of all values with and without wishes, resistances with penalty, bonuses and passive tree, requirements, a search in the gear, weapon sets side by side, notes, costs, several sets, backup files and links that share a whole set; stored in the browser only
- **Trend recommendation**, movers overview, sortable table, editable market cards and a currency detail page
- **Value stable** ranking on the dashboard: items from all categories that kept their value best over the last three days, from the trades on the GGG Currency Exchange
- **Market table** (`/market`): the whole market in one sortable, paginated table, one category live or all server-tracked categories at once from own snapshots
- **Market map** (`/market-map`): treemap of a whole category, tile size by traded volume (or listing count), color by price change in the selected range
- **Arbitrage check** (`/arbitrage`, experimental): compares trading an item directly with the detour over another main currency, from the recorded hours of the GGG Currency Exchange
- **Data sources explained** (`/data-info`): where every price comes from, how old and how accurate it is; prices converted from another currency carry a `≈`
- **Watchlist** across categories (currencies, runes, uniques, tracked items) in one shared target currency
- **Mini view** (`/mini`): compact auto-refreshing rate list for a second screen or an OBS browser source; installable as an app (web app manifest)
- **Portfolio** value calculator with an item search over all recorded categories and value history, per league, stored in the browser (JSON import/export), with a warning for positions far below their 3 day high; the special stash tabs (currency, essence, socketables, delirium, ritual, abyss, expedition, breach, fragments) can be read from pasted screenshots, showing what was added and removed per tab (experimental, evaluated in the browser)
- **Prometheus metrics** (optional `/metrics`) and snapshot category presets with an upstream budget check
- **Price alerts** via Discord, ntfy or generic webhooks (threshold and % change rules), plus personal browser alerts with system notifications
- **Server info** page with scheduler status, uptime timeline and retry queue
- **Admin area** (`/admin`, optional): edit the tracked items and price alerts in the browser after signing in with an OIDC provider such as Pocket ID, or with a password for private use
- **Fair to upstream APIs**: server-side proxy, caching and rate limiting – the browser never calls poe.ninja or GGG directly
- English and German UI

## Quick start

### Docker (recommended)

```bash
docker run -d -p 3000:3000 -v poe2-data:/data \
  -e POE2_DATABASE_PATH=/data/snapshots.sqlite \
  ghcr.io/borstihd/poe2-currency-dash:latest
```

Then open <http://localhost:3000>. For a full setup use the documented [`docker-compose.example.yml`](docker-compose.example.yml) (or [`docker-compose.postgres.example.yml`](docker-compose.postgres.example.yml) for PostgreSQL), see [Deployment](docs/deployment.md).

### From source

Requires Node.js 22.5+ and pnpm.

```bash
pnpm install
pnpm dev
```

See [Development](docs/development.md) for tests, project structure and releases.

## Documentation

| | |
|---|---|
| [Deployment](docs/deployment.md) | Docker, PostgreSQL, running it publicly |
| [Configuration](docs/configuration.md) | Environment variables, limits, logging |
| [Login](docs/authentication.md) | Optional login (OIDC or password) for the admin area and the server info |
| [Data sources](docs/data-providers.md) | GGG exchange data, poe.ninja and poe2scout, how prices are made, caching and rate limits |
| [Database & history](docs/database.md) | Snapshot history, migrations, export/import |
| [GGG Trade integration](docs/trade.md) | Tracked items and price check |
| [Armoury](docs/armoury.md) | Gear of a character from copied items |
| [Stash screenshots](docs/stash-screenshots.md) | Filling the portfolio from a screenshot and how it is recognized |
| [API & interfaces](docs/api.md) | App endpoints and upstream APIs |
| [Data flow](docs/data-flow.md) | What happens on each user action |
| [Development](docs/development.md) | Local setup, tests, demo build, CI/CD |

## Credits

- **[poe.ninja](https://poe.ninja)** ([API docs](https://poe.ninja/docs/api)) and **[poe2scout](https://poe2scout.com/)** ([API](https://api.poe2scout.com/swagger/index.html)) for the economy data.
- **[Grinding Gear Games](https://www.pathofexile.com/poe2)** for Path of Exile 2, the [Trade website](https://www.pathofexile.com/trade2/search/poe2), used read-only for price estimates, and the public [Currency Exchange API](https://www.pathofexile.com/developer/docs/reference#currencyexchange).
- **[RePoE](https://github.com/repoe-fork/repoe)** ([PoE2 data](https://repoe-fork.github.io/poe2/)) for the item names behind the GGG Currency Exchange item ids (`pnpm ggg:item-map`), the wordings (`pnpm trade:stats`) and tiers (`pnpm mod:tiers`) of modifiers in the price check and the pictures of items (`pnpm item:art`).
- **[poe2db](https://poe2db.tw/)** for the Currency Exchange gold fees per item ([Currency Exchange page](https://poe2db.tw/Currency_Exchange), `pnpm ggg:gold-fees`).
- **[Path of Exile 2 Wiki](https://www.poe2wiki.net/)**, the community wiki the item pages link to. Only links: its texts ([CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)) are not part of this app.
- Built with [Nuxt](https://nuxt.com/), [Nuxt UI](https://ui.nuxt.com/), [Tailwind CSS](https://tailwindcss.com/), [TanStack Query](https://tanstack.com/query) / [Table](https://tanstack.com/table), [Chart.js](https://www.chartjs.org/), [Drizzle ORM](https://orm.drizzle.team/) and [Vitest](https://vitest.dev/).

This project is not affiliated with or endorsed by Grinding Gear Games.

## License

[MIT](LICENSE)
