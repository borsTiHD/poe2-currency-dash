# Price alerts

The server can notify you when an exchange rate crosses a threshold or moves by a given percentage, and when the trading on the GGG Currency Exchange changes: volume jumps, supply runs low or the rate starts to swing. Server alerts are an admin feature: rules and channels live in a JSON file on the server. Admins can edit the rules [in the browser](#editing-in-the-admin-area), the channels only in the file. Every visitor can additionally set personal [browser alerts](#browser-alerts).

## Setup

1. Start the app once. It creates `alerts.json` next to the database (Docker: `/data/alerts.json`) from the bundled template `config/alerts.json`. All example channels and rules are disabled.
2. Add a channel with your webhook URL and set `"enabled": true` (or remove the field).
3. Enable or add rules that reference the channel.

Changes apply with the next check; no restart needed. Invalid channels and rules are skipped with a warning in the server log. The file contains webhook URLs and tokens, so keep it private. `/server-info` lists rules, channel ids and types and the per-league state, but never URLs or tokens.

`POE2_ALERTS_ENABLED=false` disables the feature (no file is created, nothing is evaluated), `POE2_ALERTS_CONFIG` changes the path. With `POE2_ALERTS_LINK_BASE_URL` (the public URL of the dashboard, e.g. `https://poe2.example.com`) every message links to the item's detail page. Limits: `POE2_ALERTS_MAX_RULES` (default 100) and `POE2_ALERTS_NOTIFY_TIMEOUT_MS` (default 10000), see [Configuration](configuration.md#limits).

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
    },
    {
      "id": "annul-supply-low",
      "type": "Currency",
      "itemId": "annul",
      "condition": "gggStockBelow",
      "value": 500,
      "channels": ["discord"]
    }
  ]
}
```

### Channels

| Field | Meaning |
|---|---|
| `type` | `discord` (Discord webhook, posts an embed), `ntfy` (Markdown POST with `Title`/`Tags`/`Icon`/`Click` headers) or `generic` (JSON POST, see below). |
| `url` | Webhook URL (`http`/`https`). |
| `token` | Optional, sent as `Authorization: Bearer <token>` (e.g. ntfy access tokens). |
| `enabled` | `false` skips the channel. |

The `generic` body contains `event` (`poe2-currency-dash.alert`), `ruleId`, `label`, `league`, `type`, `itemId`, `itemName`, `itemImage`, `targetId`, `targetName`, `targetImage`, `condition`, `threshold`, `windowHours`, `value` (the value compared with the threshold), `rate`, `baseline`, `ggg` (exchange numbers, see below), `url` (detail page or `null`), `triggeredAt` (epoch ms), a short `headline` and a readable `message`.

### What a message looks like

Names and icons come from the item catalog of the league (the provider's item list), Divine, Exalted and Chaos Orb from built-in data; without a catalog entry the ids are used.

- **Discord**: an embed with the rule label (or item name) as title, the event as headline, the item icon as thumbnail, a green (rising), red (falling) or yellow (exchange supply/swing) side bar, fields with the current rate and the numbers behind the alert, and the comparison currency's icon in the footer. With `POE2_ALERTS_LINK_BASE_URL` the title links to the detail page.
- **ntfy**: the same headline and fields as Markdown, the item icon as notification icon (`Icon`) and the detail page as tap target (`Click`). Non-ASCII titles are sent RFC 2047 encoded. Icons of exchange items come from the RePoE export and are WebP; ntfy only documents PNG and JPEG icons, so some clients may show their default icon instead.
- **generic**: the JSON above, including the image URLs.

### Sending a test message

In the [admin area](#editing-in-the-admin-area) every active channel has a **Test** button. It posts one short message without prices and names the reason if that fails (HTTP status, timeout or connection error). For `generic` channels the `event` is `poe2-currency-dash.test`, with `triggeredAt`, `headline` and `message`.

From a checkout of the repository you can send sample alerts to your channels to see how they look. The test only runs when `TEST_ALERTS_CONFIG` is set and really posts to the webhooks:

```bash
TEST_ALERTS_CONFIG=.data/alerts.json pnpm test:alerts
```

- `TEST_ALERTS_CHANNELS=discord,phone` limits it to these channel ids (default: every enabled channel of the file).
- `TEST_ALERTS_SAMPLES` picks the samples: `gggVolumeChange` (default), `above`, `changePercent`, `gggStockBelow` or `all`; one message per sample and channel. The numbers are made up and the titles start with `[Test]`.
- `TEST_ALERTS_LINK_BASE_URL` (or `POE2_ALERTS_LINK_BASE_URL`) adds the detail page link.

A failed delivery (HTTP error, timeout) fails the test after the usual retry.

### Rules

| Field | Default | Meaning |
|---|---|---|
| `id` | – | Unique id; the stored state is keyed by it, so renaming resets the state. |
| `label` | `itemId / targetId` | Name used in messages. |
| `league` | all leagues | Only snapshots of this league; without it the rule runs for every league that gets snapshots (state per league). When you add it later, `/server-info` only shows that league and the states of other leagues are deleted at the next check. |
| `type` | `Currency` | Category of the snapshot (`Currency`, `Runes`, `UniqueWeapons`, `TrackedItems`, …). |
| `itemId`, `targetId` | –, `exalted` | Item ids as in the dashboard URL (`/currency/<id>`). The rate is `targetId` per 1 `itemId`; for non-Currency categories `divine`, `exalted` and `chaos` are available as targets. Exchange rules use the target only for the rate shown in the message. |
| `condition` | – | Price: `above` / `below` (rate vs. `value`) or `changePercent` (change of the rate over `windowHours`; negative `value` = drop of at least that much, positive = rise). GGG Currency Exchange: `gggVolumeChange`, `gggStockBelow`, `gggSwingAbove`, see [Exchange rules](#exchange-rules). |
| `value` | – | Threshold: rate for `above`/`below` (> 0), percent for `changePercent` and `gggVolumeChange` (non-zero, > -100), units for `gggStockBelow` (> 0), percent for `gggSwingAbove` (> 0). |
| `windowHours` | `24` | Window for `changePercent`. |
| `cooldownMinutes` | `60` | Minimum time between two notifications of the rule (per league). |
| `channels` | – | Channel ids; a rule without a usable channel is skipped. |
| `enabled` | `true` | `false` skips the rule. |

### Exchange rules

These conditions read the hourly [GGG Currency Exchange](data-providers.md#ggg-currency-exchange) data (`POE2_GGG_EXCHANGE_ENABLED`, on by default) of the recorded league and use the same numbers as the market table columns. They work for items that are traded on the exchange (not for unique categories or `TrackedItems`; such rules are skipped with a warning) and look at the last 24 stored hours:

| Condition | Value | Fires when |
|---|---|---|
| `gggVolumeChange` | percent, e.g. `100` = doubled, `-50` = halved | the traded units of the last 24 hours differ from the average day of up to 7 full days before by at least `value` %. Needs at least 3 such days. |
| `gggStockBelow` | units | the order book supply (median over the hours of the lowest stock offered against Divine, Exalted and Chaos Orb) is below `value`. |
| `gggSwingAbove` | percent | the median distance of the hourly rate from its 24 hour median is above `value` %. Cheap items swing more: a typical item moves about 10 %, so pick the threshold per item (the market table's "Swing" column shows the current value). Needs at least 6 traded hours. |

They are checked once per stored exchange hour, after the exchange task has caught up (not during the first backfill), and only while that hour is at most 6 hours old. An item that the exchange data cannot match to a dashboard item is skipped with one warning in the log.

### Editing in the admin area

With a [login](authentication.md) the rules can also be edited at `/admin` (tab **Price alerts**), without a restart. Editing by hand still works, also side by side.

- **Channels stay in the file.** The page shows their id, type and whether they are on, never the address or token. Without an active channel nothing is reported; the page says so.
- **Only the changed rule is touched.** Disabled rules, unknown fields and rules the server cannot use stay in the file. The latter and all rules that share an id are listed, but can only be repaired by hand.
- **Changes by hand win:** if the file changed since the page was loaded, nothing is saved and the list is reloaded.
- **Backup:** the previous content is kept next to the file as `alerts.json.bak`, with the same permissions. It contains your webhook addresses and tokens too, so keep it private.
- **Write access:** the file and its folder must be writable for the server (uid 1000 in Docker). Otherwise the page is read-only and says why. A file with invalid JSON is never overwritten.
- **The id is fixed** after a rule was created. New ids consist of lowercase letters, digits, `-` and `_`.
- **A changed trigger starts over:** when the item, comparison currency, condition, threshold, time window or league changes, the stored state of the rule is deleted, including its cooldown. If the condition already holds, the rule reports at the next check. The name, the channels, the cooldown and turning a rule off and on keep the state. After a change by hand in the file the old state stays.
- At most `POE2_ALERTS_MAX_RULES` (100) rules can be turned on there.
- The page warns about rules that are never checked, e.g. because the server does not record their league or category.

## When an alert fires

Price rules are checked every time a snapshot of their category is stored: by the snapshot scheduler, after every new GGG hour for categories [priced from GGG data](data-providers.md#prices-from-ggg-data), by `/api/exchange` cache refreshes for the others and, for `TrackedItems`, by the tracked items task. So they only cover categories and leagues that actually get snapshots (see `POE2_SNAPSHOT_TYPES`/`POE2_SNAPSHOT_LEAGUES`). Exchange rules are checked after every stored exchange hour of the recorded league.

- A rule fires when its condition **starts** to hold. While it keeps holding nothing is sent; it has to stop holding once before it can fire again.
- `cooldownMinutes` additionally limits how often it fires. If the condition starts to hold during the cooldown, it fires at the first check after the cooldown if it still holds.
- Rates are the prices of the dashboard, so a rule against a currency the item is hardly traded for uses a [converted price](data-providers.md#converted-prices).
- `changePercent` compares with the oldest stored snapshot inside the window. It needs history that covers at least 75 % of the window; until then the rule is not evaluated.
- Webhooks are sent in the background (never blocking a request), retried once after 2 seconds, and the result is stored as "last delivered" / "last error" on `/server-info`.

## Browser alerts

Independent of the server alerts, every visitor can create personal alerts in the UI:

- Open an item's detail page and click the bell next to its name. Pick **at or above** / **at or below** and a threshold in the selected comparison currency (rate = target units per 1 item, independent of the "invert" switch).
- The bell in the app header lists all alerts with the current rate, shows which ones are met and lets you remove them or allow system notifications.
- Alerts are stored in the browser (`localStorage` key `poe2-dashboard:browser-alerts:v1`, synced across tabs), at most 20 alerts across 6 league/category combinations. Nothing is sent to the server besides the normal `/api/exchange` requests.
- They are only checked while a tab of the dashboard is open: prices are refetched every `POE2_CACHE_EXCHANGE_MINUTES` (at least once per minute), so no extra upstream requests happen. There is no service worker or push service, so closed tabs never notify. Use the server alerts for reliable delivery.
- An alert fires when its condition starts to hold. If it already holds when you create it, it fires only after the rate left the range and came back. A fired alert shows a message in the page and, after you allowed it, a system notification; it re-arms as soon as the condition stops holding.
