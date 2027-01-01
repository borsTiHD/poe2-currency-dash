# Development

## Requirements

- Node.js 22.5+ (CI and the Docker image use Node 26)
- [pnpm](https://pnpm.io/) (the only supported package manager)

## Setup

```bash
pnpm install
pnpm dev
```

Copy [`.env.example`](../.env.example) to `.env` to change settings, see [Configuration](configuration.md).

Build / preview:

```bash
pnpm build
pnpm preview
```

## Login in development

The [admin area](authentication.md) needs a login. The quickest way is a password in `.env`:

```bash
POE2_ADMIN_PASSWORD=<at least 12 characters>
```

To test the OIDC login, create a separate client at your provider, so the one of the live server stays untouched. Register `http://localhost:3000/api/auth/callback` as callback URL and add the [`POE2_OIDC_*` settings](authentication.md#settings) with this URL to `.env`. The port must be the one of the dev server, which moves on when 3000 is taken; `pnpm dev --port 3001` picks another one. Open the dashboard under `localhost` then, not under an IP address.

Changes in the admin area are written to the files next to your local database (`.data/` by default).

## Quality checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage   # optional: coverage report (text + HTML in coverage/)
```

Vitest runs all tests with SQLite and those that use a database once more with an in-memory PGlite (PostgreSQL) database (`--project sqlite` or `--project postgres` for only one of them). Tests cannot send real requests or open the database in `.data`. A real PostgreSQL integration test runs when `TEST_POSTGRES_URL` is set (it resets that database, use a throwaway one):

```bash
TEST_POSTGRES_URL=postgres://poe2:poe2@localhost:5432/poe2 pnpm vitest run tests/postgresIntegration.test.ts
```

`pnpm test:alerts` sends sample alert messages to the channels of an alerts config when `TEST_ALERTS_CONFIG` is set (real webhooks, see [Price alerts](alerts.md#sending-a-test-message)); without it the test is skipped:

```bash
TEST_ALERTS_CONFIG=.data/alerts.json pnpm test:alerts
```

## Project structure

```text
app/
  pages/                          # Dashboard, currency detail, market, price check, armoury, data info, server info
  components/dashboard/           # Controls, charts, stats, table
  components/item-editor/         # Search editor: paste an item, find modifiers, limits
  components/item/                # One item, for several pages: card, GGG Trade link, search in the game, known prices
  composables/usePoeApi.ts        # TanStack Query hooks (client -> /api/* only)
  composables/useCurrencyDashboard.ts  # Main dashboard state, connects the useDashboard* parts
  utils/rates.ts                  # Cross-rate math + formatting
  demo/                           # Static demo build (fixture + in-browser API mock)
server/
  api/                            # /api/* routes (leagues, exchange, history, trade, server-info, config, auth)
  tasks/snapshot/                 # Snapshot tasks (exchange, ggg-exchange, trade-items)
  plugins/                        # Runtime schedulers, database lifecycle
  utils/providers/                # Exchange providers (poe.ninja, poe2scout)
  utils/gggOverview.ts            # Prices calculated from the GGG exchange hours
  utils/upstreamFetch.ts          # Rate-limited upstream fetch (per-host spacing, 429 backoff)
  utils/limits.ts                 # All tunable limits
  utils/db.ts                     # Drizzle DB client (SQLite / PostgreSQL) + migrations
  database/{sqlite,postgres}/     # Drizzle schemas + migrations
shared/                           # Types, constants and utils shared by app and server
i18n/locales/                     # en.json / de.json translation messages
config/tracked-items.json         # Default tracked items template
scripts/                          # db export/import, demo fixture
tests/                            # Vitest tests
docs/                             # Documentation
```

[`AGENTS.md`](../AGENTS.md) contains a detailed architecture and conventions reference (also used by AI coding agents). Read its section [Reuse First](../AGENTS.md#reuse-first) before you add a component, composable or helper: it lists the shared parts and where new ones belong.

## Database schema changes

Keep `server/database/sqlite/schema.ts` and `server/database/postgres/schema.ts` in sync, then generate migrations for both dialects:

```bash
pnpm db:generate
```

`pnpm db:studio` opens Drizzle Studio (Postgres if `POE2_DATABASE_URL` is set, else SQLite). See [Database](database.md#migrations).

## Translations

All UI strings use `@nuxtjs/i18n`. New strings must be added to both `i18n/locales/en.json` and `i18n/locales/de.json` (`tests/i18n.test.ts` checks that the locales match).

## GGG item map

`shared/data/gggItems.json` maps the item ids of the public GGG Currency Exchange API (`Metadata/Items/...`) to item names and art paths. It is the basis for matching GGG exchange markets to provider lines by name (`matchGggItemsToLines` in `shared/utils/gggItems.ts`).

- `pnpm ggg:item-map` reads the item ids from the last completed hours of `https://web.poecdn.com/api/currency-exchange/poe2` (all leagues, never the running hour, 2s between requests, ~3 MB per hour) and the names from the community RePoE PoE2 export (`https://repoe-fork.github.io/poe2/base_items.min.json`). Options: `--hours <1-48>` (default 6), `--exchange <file,...>` (local exchange responses instead of the API), `--base-items <url|file>`, `--out`, `--fresh` (drop entries of the existing map).
- `pnpm trade:stats` refreshes the modifier list of the price check (`shared/data/tradeStats.json`), see [Trade integration](trade.md#modifier-list).
- `pnpm mod:tiers` refreshes the [tiers](trade.md#tiers) of prefixes and suffixes per item class (`shared/data/modTiers.json`) from two RePoE exports (~1 MB). Run it after `pnpm trade:stats`, whose stat ids it uses. Options: `--mods <file>`, `--by-base <file>`, `--out`.
- `pnpm item:art` reads the picture paths of base types and uniques from the RePoE export for the [item preview](trade.md#item-preview). Options: `--base-items <file>`, `--uniques <file>`, `--out`.
- `pnpm ggg:gold-fees` reads the Currency Exchange gold fee per unit from `https://poe2db.tw/Currency_Exchange` (one request, the page lists every exchange category) and writes `shared/data/gggGoldFees.json`, keyed by normalized item name. GGG's API has no fee data. Options: `--page <url|file>`, `--out`, `--fresh`. Run it once per patch and commit the result.
- Existing entries are kept, so ids that only show up now and then stay mapped. Ids without a name in the export are listed as warnings and left out.
- Both scripts only write their file when items or fees changed; `--report <file>` appends the changes as Markdown.
- `pnpm ggg:changelog` lists versions of the [GGG developer changelog](https://www.pathofexile.com/developer/docs/changelog) that are not in `.github/ggg-changelog-known.json`.
- The `ggg-data` workflow runs all three every week (see [CI/CD](#cicd--releases)); run it by hand after a new league or patch.

## Static demo (GitHub Pages)

A server-less demo SPA can be built from a committed fixture of real prices; history is generated in the browser on every visit.

- `pnpm demo:fixture --url http://localhost:3000` refreshes the fixture in `app/demo/fixture/` from a running instance (`--league`, `--types` optional). Commit the result.
- `pnpm generate:demo` builds the SPA into `.output/public` (set `NUXT_APP_BASE_URL=/<repo>/` for project pages, optional `NUXT_PUBLIC_REPOSITORY_URL` to override the header/banner repository link (default: `repository` from `package.json`, empty hides it)); `pnpm dev:demo` runs the demo mode locally.
- `.github/workflows/pages.yml` deploys it after every successful release (when the `release` workflow has finished) or manually via **Run workflow**. Enable it once under **Settings → Pages → Build and deployment → Source: GitHub Actions**.
- Price check, tracked items, the arbitrage page and the server info page work with pseudo values (the "Open on GGG Trade" link still opens the real search); the demo never calls poe.ninja or the GGG trade API.

## CI/CD & releases

- **CI** (`.github/workflows/ci.yml`): runs on branch pushes and pull requests. Lint, typecheck and tests must pass before the Docker image build check (`push: false`) runs.
- **Release** (`.github/workflows/release.yml`): triggered by pushing a semantic-version tag (`X.Y.Z` or `vX.Y.Z`) on the current commit of the default branch (`main`). The workflow validates the tag, runs lint/typecheck/tests, bumps `package.json` to the tag version and commits it (`chore(release): vX.Y.Z`), builds and publishes the Docker image and finally creates a GitHub release with auto-generated notes and the `docker pull` command (an existing release for the tag is left untouched on reruns). If the default branch advances before the bump job starts, the release fails instead of rewriting history.
- **GGG data** (`.github/workflows/ggg-data.yml`): every Monday or manually via **Run workflow**. Changed items or gold fees end up in a pull request from the branch `automation/ggg-data` (overwritten by every run, do not commit there); typecheck and tests run inside the workflow, because pull requests of the built-in token do not start the CI. New versions in the GGG developer changelog open an issue labelled `ggg-changelog` with a checklist; every version is reported once, keep the label and the hidden marker in the issue text. The run fails when a source cannot be read. Requires **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**. GitHub pauses scheduled workflows after 60 days without repository activity.
- **Published image**: `ghcr.io/borstihd/poe2-currency-dash` with tags `latest`, `1`, `1.0`, `1.0.0` for release `1.0.0` (a `v` prefix is stripped).
- The release workflow uses the built-in `GITHUB_TOKEN` and needs workflow permissions `contents: write` and `packages: write`. The version commit created with that token does not trigger another workflow run; the release workflow builds the image itself.
- The actions are pinned to a commit (`uses: owner/action@<sha> # vX.Y.Z`), so a moved tag cannot change what runs. Dependabot (`.github/dependabot.yml`) opens one pull request a week with new versions, at the earliest a week after their release. Pin new actions the same way.

Example release:

```bash
git checkout main
git pull --ff-only
git tag 1.0.0
git push origin 1.0.0
```

`pnpm version` is not required: the tag defines the version. Existing semver tags are not moved; a rerun is allowed when the default branch HEAD is the matching version bump commit for that tag.
