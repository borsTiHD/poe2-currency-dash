# Price alerts

The server can notify you when an exchange rate crosses a threshold or moves by a given percentage. Server alerts are an admin feature: rules and channels live in a JSON file on the server, there is no UI to edit them. Every visitor can additionally set personal [browser alerts](#browser-alerts).

## Setup

1. Start the app once. It creates `alerts.json` next to the database (Docker: `/data/alerts.json`) from the bundled template `config/alerts.json`. All example channels and rules are disabled.
2. Add a channel with your webhook URL and set `"enabled": true` (or remove the field).
3. Enable or add rules that reference the channel.

Changes apply with the next stored snapshot; no restart needed. Invalid channels and rules are skipped with a warning in the server log. The file contains webhook URLs and tokens, so keep it private. `/server-info` lists rules, channel ids and types and the per-league state, but never URLs or tokens.

`POE2_ALERTS_ENABLED=false` disables the feature (no file is created, nothing is evaluated), `POE2_ALERTS_CONFIG` changes the path. Limits: `POE2_ALERTS_MAX_RULES` (default 100) and `POE2_ALERTS_NOTIFY_TIMEOUT_MS` (default 10000), see [Configuration](configuration.md#limits).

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

Rules are checked every time a snapshot of their category is stored: by the snapshot scheduler, by `/api/exchange` cache refreshes and, for `TrackedItems`, by the tracked items task. So alerts only cover categories and leagues that actually get snapshots (see `POE2_SNAPSHOT_TYPES`/`POE2_SNAPSHOT_LEAGUES`).

- A rule fires when its condition **starts** to hold. While it keeps holding nothing is sent; it has to stop holding once before it can fire again.
- `cooldownMinutes` additionally limits how often it fires. If the condition starts to hold during the cooldown, it fires at the first check after the cooldown if it still holds.
- `changePercent` compares with the oldest stored snapshot inside the window. It needs history that covers at least 75 % of the window; until then the rule is not evaluated.
- Webhooks are sent in the background (never blocking a request), retried once after 2 seconds, and the result is stored as "last delivered" / "last error" on `/server-info`.

## Browser alerts

Independent of the server alerts, every visitor can create personal alerts in the UI:

- Open an item's detail page and click the bell next to its name. Pick **at or above** / **at or below** and a threshold in the selected comparison currency (rate = target units per 1 item, independent of the "invert" switch).
- The bell in the app header lists all alerts with the current rate, shows which ones are met and lets you remove them or allow system notifications.
- Alerts are stored in the browser (`localStorage` key `poe2-dashboard:browser-alerts:v1`, synced across tabs), at most 20 alerts across 6 league/category combinations. Nothing is sent to the server besides the normal `/api/exchange` requests.
- They are only checked while a tab of the dashboard is open: prices are refetched every `POE2_CACHE_EXCHANGE_MINUTES` (at least once per minute), so no extra upstream requests happen. There is no service worker or push service, so closed tabs never notify. Use the server alerts for reliable delivery.
- An alert fires when its condition starts to hold. If it already holds when you create it, it fires only after the rate left the range and came back. A fired alert shows a message in the page and, after you allowed it, a system notification; it re-arms as soon as the condition stops holding.
