# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Path of Exile 2 players from the public community. Some know the currency economy well, others open the tool for the first time via a shared link. Two recurring situations: a quick glance on a second monitor while playing (between maps: is this exchange rate good, which way is it trending), and a deliberate analysis session at a desk (charts, history, comparisons, table). Mobile is secondary.

## Product Purpose

A self-hosted Path of Exile 2 currency dashboard. It shows current exchange rates between currencies and items of a league, reconstructs and stores price history, compares selected currencies over time, points out the strongest recent trend, and offers a free GGG Trade price check for crafting bases. Success: a player understands the current rate and its direction within seconds, and can dig into history without friction.

## Positioning

Unlike poe.ninja itself, it keeps its own local snapshot history (hourly, OHLC-aggregated, with volume), lets the user express every value in any target currency (Divine, Exalted, Chaos or any category item) in either direction, and combines market overview, per-pair detail, tracked crafting bases and trade price checks in one self-hostable app.

## Operating Context

- Data from poe.ninja (default) or poe2scout via a server-side proxy/cache; GGG Trade API for tracked items; the price check only opens a prepared search on the official trade site. The client only talks to the local `/api/*`.
- Pages: market overview (`/`), currency pair detail (`/currency/:id`), price check (`/price-check`), armoury (`/armoury`), server info (`/server-info`, can be disabled).
- UI language English and German; light and dark mode.
- A static demo with synthetic history shows the app without a server (GitHub Pages).

## Capabilities and Constraints

- League, category (Currency, uniques, tracked items, ...), target currency, time range (24h, 3d, 7d, 30d, 90d, all), invert rate direction, log scale, chart zoom, line/candles, per-category persisted selections and stat cards.
- Rate limits are real: the UI must never trigger extra upstream calls; it communicates cached/rate-limited states honestly.
- Numbers formatted with at most one decimal.
- Stack: Nuxt 4, Nuxt UI 4, Tailwind CSS 4, Chart.js. Nuxt UI ESLint rules forbid raw palette color classes.

## Brand Commitments

- Name: poe2-currency-dash. Not affiliated with Grinding Gear Games; data credit to poe.ninja / poe2scout; GGG Currency Exchange item names from RePoE; Currency Exchange gold fees from poe2db.
- The look may be subtly inspired by the world of Path of Exile (materials, colour), but must be its own tool and must not copy game UI assets. Item and currency icons come from the data providers.

## Evidence on Hand

- Currency/item icons and names from the provider APIs.
- No testimonials, user counts or endorsements exist; do not invent any.

## Product Principles

1. Rate and direction first: the current value and its trend must be readable at a glance from across a desk.
2. Honest data: show where numbers come from, how fresh they are, and where history is missing.
3. Dense but calm: analysis depth without visual noise; secondary explanations recede until needed.
4. One control model: league, category, target and range behave the same on every page.
