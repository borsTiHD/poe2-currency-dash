# Documentation

| Topic | Contents |
|---|---|
| [Deployment](deployment.md) | Docker Compose, persistent volume, PostgreSQL, public deployment hardening |
| [Configuration](configuration.md) | Environment variables, limits, server logging |
| [Login](authentication.md) | Admin area and protected server info with an OIDC provider or an admin password |
| [Data sources](data-providers.md) | How prices are made from GGG exchange data, poe.ninja vs. poe2scout, converted prices, caching and rate-limit strategy |
| [Database & snapshot history](database.md) | How history is collected and stored, cross-rate math, migrations, export/import |
| [Database size & performance](database-size.md) | Expected size per configuration, when SQLite gets slow, rating on the Server info page, self-assessment, maintenance |
| [GGG Trade integration](trade.md) | Tracked items config, price estimate, price check |
| [Armoury](armoury.md) | Gear of a character from copied items: where items go, comparing before you swap or buy, bench, costs, wishes and how your item compares, editing an item and resetting it, sums of all values, resistances with penalty and bonuses, requirements, searches, sets, sharing a set by link, files |
| [Stash screenshots](stash-screenshots.md) | Filling the portfolio from screenshots of the special stash tabs, how the recognition works, limits |
| [Price alerts](alerts.md) | Alert rules, Discord/ntfy/webhook channels, trigger semantics |
| [API & interfaces](api.md) | App endpoints, upstream APIs, internal interfaces |
| [Data flow](data-flow.md) | Which user action triggers which request, what is cached and persisted |
| [Development](development.md) | Local setup, tests, project structure, static demo, CI/CD and releases |
