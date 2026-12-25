# GGG Trade integration

The GGG Trade integration is optional (`POE2_TRADE_ENABLED`, default `true`). It powers the **Tracked Items** category and the **Price check** page (`/price-check`). It uses the Trade website API `https://www.pathofexile.com/api/trade2` via server-side Search + Fetch requests with dynamic `X-Rate-Limit-*` header parsing, `Retry-After` backoff, a global request queue and the app's User-Agent (set [`POE2_CONTACT`](configuration.md#contact)).

> [!WARNING]
> The Trade website API is not a documented public developer-platform API and has no stability guarantee. Keep usage conservative.

## Tracked items

`server/plugins/tradeScheduler.ts` ensures the JSON config exists on startup and runs the Nitro task `snapshot:trade-items` shortly after boot and then every `POE2_TRADE_ITEM_INTERVAL_MINUTES` minutes (default 120).

The default template is tracked in the repository at [`config/tracked-items.json`](../config/tracked-items.json) (also included in the Docker image). On first start it is copied to the runtime config path if that file does not exist yet. The runtime path defaults to `tracked-items.json` next to `POE2_DATABASE_PATH` — in the Docker image that is `/data/tracked-items.json`, so it persists with the `/data` volume. Override with `POE2_TRADE_ITEMS_CONFIG`.

```json
{
  "description": "Tracked Path of Exile 2 items for the GGG trade price task. Edit this file; changes apply on the next scheduler run. A profile needs baseType and/or name.",
  "items": [
    {
      "id": "heavy-belt-normal-ilvl82",
      "label": "Heavy Belt (Normal, ilvl 82+)",
      "baseType": "Heavy Belt",
      "rarity": "normal",
      "minItemLevel": 82,
      "maxItemLevel": null,
      "minQuality": 0,
      "corrupted": false,
      "instantBuyout": true,
      "onlineOnly": true,
      "enabled": true
    }
  ]
}
```

Supported profile fields:

| Field | Description |
|---|---|
| `id` | Stable unique key. |
| `label` | Display name. |
| `baseType` / `name` | At least one is required. |
| `rarity` | `normal`, `magic`, `rare`, `unique` or `any`. Defaults to `normal` with `baseType` only, `unique` with `name`. |
| `minItemLevel` / `maxItemLevel` | Item level range. |
| `minQuality` | Minimum quality. |
| `corrupted` | Corrupted filter. |
| `instantBuyout` | Default `true`: only Instant Buyout listings (trade status `securable`, the same offers as the in-game market). `false` also includes In Person listings, which are often stale or never answered and can be far below the real market price. |
| `onlineOnly` | Only used with `instantBuyout: false`: `true` (default) = online sellers (`available`), `false` = any status. |
| `enabled` | Disable a profile without removing it. |

### Editing in the admin area

With a [login](authentication.md) the same file can be edited at `/admin`, without a restart. Editing by hand still works, also side by side:

- **Only the changed entry is touched.** Disabled entries, unknown fields and entries the server cannot use stay in the file. The latter and repeated ids are listed, but can only be repaired by hand.
- **Changes by hand win:** if the file changed since the page was loaded, nothing is saved and the list is reloaded.
- **Backup:** the previous content is kept next to the file as `tracked-items.json.bak`.
- **Write access:** the file and its folder must be writable for the server (uid 1000 in Docker). Otherwise the page is read-only and says why. A file with invalid JSON is never overwritten.
- **The id is fixed** after an item was created, because price history, alerts and watchlists use it. New ids consist of lowercase letters, digits, `-` and `_`.
- **Deleting** keeps the price history until the retention ends. A new item with the same id continues it; the form warns about that.
- At most `POE2_TRADE_MAX_TRACKED_ITEMS` (30) items can be active there.

The server fetches the price of an item right away when it was added, switched on or got another search; the other items keep their schedule. This costs up to 4 requests per league and goes through the same queue as all GGG Trade requests. Several changes in a row share one run. If the request fails or finds no offers, the page shows the reason while the server tries again (a few attempts, see `POE2_SCHEDULER_RETRY_*` in the [configuration](configuration.md)). Changes made by hand in the file get their price with the next run.

Until the first price arrives, the item page says so and names the next query.

Tracked profiles are not limited to crafting bases — unique items or other trade-searchable items can be configured too.

The task stores the latest quotes in `tracked_item_quotes` and appends snapshots under type `TrackedItems` (including Divine/Exalted/Chaos reference values and the listing count). `TrackedItems` appears as the **Tracked Items** category in the dashboard. If a trade request is rate-limited, the remaining profiles in that run are skipped and the last stored values remain visible.

## Price estimate

For every search the server fetches the `POE2_TRADE_PRICE_SAMPLE_SIZE` cheapest listings (default 20, in chunks of 10) and converts them via the latest Currency snapshot rates. Listings indexed less than `POE2_TRADE_MIN_LISTING_AGE_SECONDS` ago (default 30, `0` = off, based on the listing's `indexed` time) are skipped, because fresh underpriced Instant Buyout offers are usually bought within seconds; to keep the sample size, one extra fetch chunk of 10 listings may be requested. The price check always uses Instant Buyout listings. The stored/displayed estimate follows `POE2_TRADE_PRICE_METHOD`:

- `trimmed` (default) – interquartile mean (average of the middle 50 %)
- `median`
- `min`

Median and minimum are always returned as additional information.

## Price check

The dedicated **Price check** page (`/price-check`) calls `GET /api/trade/search`. The browser never calls GGG directly: the server performs the search/fetch through the shared trade limiter (so GGG counts the server IP, not the individual browser), caches results for 10 minutes, allows one live search per client every 10 seconds, and returns the estimate in Divine/Exalted/Chaos plus counts and a link to GGG Trade. The UI clearly explains this and that estimates are not guaranteed.

- Search inputs and league are synced to the URL query (`league`, `baseType`, `name`, `rarity`, `minItemLevel`, `minQuality`), so links are shareable and opening a link with search criteria runs the search automatically.
- Even when the API is rate-limited or busy, the server returns a pre-filled official `tradeUrl`, so the UI can offer **Open on GGG Trade** immediately.
- While typing, the criteria are matched against the configured tracked-item profiles; exact/possible matches show a **View history** link to the tracked item's detail page.
- Disable the page with `POE2_TRADE_SEARCH_ENABLED=false`; the server-wide limits are listed in [Configuration → Limits](configuration.md#limits).
