# Price alerts

The server can notify you when an exchange rate crosses a threshold or moves by a given percentage. Alerts are an admin feature: rules and channels live in a JSON file on the server, there is no UI to edit them.

## Setup

1. Start the app once. It creates `alerts.json` next to the database (Docker: `/data/alerts.json`) from the bundled template `config/alerts.json`. All example channels and rules are disabled.
2. Add a channel with your webhook URL and set `"enabled": true` (or remove the field).
3. Enable or add rules that reference the channel.

Changes apply with the next stored snapshot; no restart needed. Invalid channels and rules are skipped with a warning in the server log. The file contains webhook URLs and tokens, so keep it private. `/server-info` lists rules, channel ids and types and the per-league state, but never URLs or tokens.

`NUXT_ALERTS_ENABLED=false` disables the feature (no file is created, nothing is evaluated), `NUXT_ALERTS_CONFIG` changes the path. Limits: `NUXT_ALERTS_MAX_RULES` (default 100) and `NUXT_ALERTS_NOTIFY_TIMEOUT_MS` (default 10000), see [Configuration](configuration.md#limits).

## File format

```json
{
  "channels": {
    "discord": { "type": "discord", "url": "https://discord.com/api/webhooks/<id>/<token>" },
    "phone": { "type": "ntfy", "url": "https://ntfy.sh/my-poe2-topic", "token": "tk_optional" },
    "automation": { "type": "generic", "url": "https://example.com/hooks/poe2" }
  },
  "rules": [
    {
      "id": "divine-above-300-exalted",
      "label": "Divine Orb above 300 Exalted",
      "type": "Currency",
      "itemId": "divine",
      "targetId": "exalted",
      "condition": "above",
      "value": 300,
      "cooldownMinutes": 360,
      "channels": ["discord", "phone"]
    },
    {
      "id": "mirror-drop",
      "league": "Standard",
      "itemId": "mirror",
      "targetId": "divine",
      "condition": "changePercent",
      "value": -10,
      "windowHours": 24,
      "channels": ["phone"]
    }
  ]
}
```

### Channels

| Field | Meaning |
|---|---|
| `type` | `discord` (Discord webhook, posts `content`), `ntfy` (plain-text POST with `Title`/`Tags` headers) or `generic` (JSON POST, see below). |
| `url` | Webhook URL (`http`/`https`). |
| `token` | Optional, sent as `Authorization: Bearer <token>` (e.g. ntfy access tokens). |
| `enabled` | `false` skips the channel. |

The `generic` body contains `event` (`poe2-currency-dash.alert`), `ruleId`, `label`, `league`, `type`, `itemId`, `targetId`, `condition`, `threshold`, `windowHours`, `value` (rate or % change), `rate`, `baseline`, `triggeredAt` (epoch ms) and a readable `message`.

### Rules

| Field | Default | Meaning |
|---|---|---|
| `id` | – | Unique id; the stored state is keyed by it, so renaming resets the state. |
| `label` | `itemId / targetId` | Name used in messages. |
| `league` | all leagues | Only snapshots of this league; without it the rule runs for every league that gets snapshots (state per league). |
| `type` | `Currency` | Category of the snapshot (`Currency`, `Runes`, `UniqueWeapons`, `TrackedItems`, …). |
| `itemId`, `targetId` | –, `exalted` | Item ids as in the dashboard URL (`/currency/<id>`). The rate is `targetId` per 1 `itemId`; for non-Currency categories `divine`, `exalted` and `chaos` are available as targets. |
| `condition` | – | `above` / `below` (rate vs. `value`) or `changePercent` (change of the rate over `windowHours`; negative `value` = drop of at least that much, positive = rise). |
| `value` | – | Threshold: rate for `above`/`below` (> 0), percent for `changePercent` (non-zero, > -100). |
| `windowHours` | `24` | Window for `changePercent`. |
| `cooldownMinutes` | `60` | Minimum time between two notifications of the rule (per league). |
| `channels` | – | Channel ids; a rule without a usable channel is skipped. |
| `enabled` | `true` | `false` skips the rule. |

## When an alert fires

Rules are checked every time a snapshot of their category is stored: by the snapshot scheduler, by `/api/exchange` cache refreshes and, for `TrackedItems`, by the tracked items task. So alerts only cover categories and leagues that actually get snapshots (see `NUXT_SNAPSHOT_TYPES`/`NUXT_SNAPSHOT_LEAGUES`).

- A rule fires when its condition **starts** to hold. While it keeps holding nothing is sent; it has to stop holding once before it can fire again.
- `cooldownMinutes` additionally limits how often it fires. If the condition starts to hold during the cooldown, it fires at the first check after the cooldown if it still holds.
- `changePercent` compares with the oldest stored snapshot inside the window. It needs history that covers at least 75 % of the window; until then the rule is not evaluated.
- Webhooks are sent in the background (never blocking a request), retried once after 2 seconds, and the result is stored as "last delivered" / "last error" on `/server-info`.
