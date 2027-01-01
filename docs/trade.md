# GGG Trade integration

The GGG Trade integration is optional (`POE2_TRADE_ENABLED`, default `true`). It powers the **Tracked Items** category. It uses the Trade website API `https://www.pathofexile.com/api/trade2` via server-side Search + Fetch requests with dynamic `X-Rate-Limit-*` header parsing, `Retry-After` backoff, a global request queue and the app's User-Agent (set [`POE2_CONTACT`](configuration.md#contact)).

> [!WARNING]
> The Trade website API is not a documented public developer-platform API and has no stability guarantee. GGG's [terms of use](https://www.pathofexile.com/legal/terms-of-use-and-privacy-policy) also restrict automated access to the website, and GGG support does not approve individual tools. Keep usage conservative; `POE2_TRADE_ENABLED=false` switches all of these requests off, the [price check](#price-check) keeps working.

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
| `baseType` / `name` / `term` / `category` | At least one is required. `name` is the exact name of a unique, `term` is free text that also finds parts of a name and names of rare items, `category` is an item class of GGG Trade such as `armour.gloves` (only used without `baseType`). |
| `rarity` | `normal`, `magic`, `rare`, `unique`, `nonunique` or `any`. Defaults to `unique` with `name`, `nonunique` with `stats`, else `normal`. |
| `minItemLevel` / `maxItemLevel` | Item level range. |
| `minQuality` / `maxQuality` | Quality range. |
| `equipment` | Values of the item with `min` and/or `max`: `ar` (armour), `ev` (evasion), `es` (energy shield), `ward`, `pdps`, `edps`, `crit`, `aps`, `reload_time`, `block`, `spirit`, `rune_sockets`. |
| `stats` | Modifiers and totals, at most 30, see [below](#tracked-items-with-modifiers). |
| `minMatches` | How many of the `stats` an offer needs, all by default. |
| `corrupted` | Corrupted filter. |
| `instantBuyout` | Default `true`: only Instant Buyout listings (trade status `securable`, the same offers as the in-game market). `false` also includes In Person listings, which are often stale or never answered and can be far below the real market price. |
| `onlineOnly` | Only used with `instantBuyout: false`: `true` (default) = online sellers (`available`), `false` = any status. |
| `enabled` | Disable a profile without removing it. |

### Tracked items with modifiers

```json
{
  "id": "life-gloves",
  "label": "Gloves with life and resistances",
  "category": "armour.gloves",
  "rarity": "nonunique",
  "equipment": { "ar": { "min": 50 } },
  "stats": [
    { "ids": ["pseudo.pseudo_total_life"], "text": "+# to maximum Life", "min": 80 },
    { "ids": ["pseudo.pseudo_total_elemental_resistance"], "text": "+#% total to Elemental Resistances", "min": 40 }
  ]
}
```

`ids` are GGG's stat ids (any of them counts), `min`/`max` the limits, and `text` is only there for people. The easiest way to get such an entry is the admin area.

- **The price is for similar items,** not for exactly the one you pasted. Narrow searches often find no offers, and then there is no price; `minMatches` helps.
- **An entry with an unusable `category`, `equipment`, `stats` or `minMatches` is skipped** with a warning instead of searched without it, because that would store the price of other items.
- A search with modifiers costs as many requests as one without.

### Editing in the admin area

With a [login](authentication.md) the same file can be edited at `/admin`, without a restart. Editing by hand still works, also side by side:

- **The form uses the [item editor](#price-check) of the price check:** paste an item or enter the search by hand. Only the selected conditions are saved, with the limits as shown; the pasted item itself is not.
- **From the price check:** admins find "Add as tracked item" below the link to GGG Trade, which opens the form with that search.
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

For every search the server fetches the `POE2_TRADE_PRICE_SAMPLE_SIZE` cheapest listings (default 20, in chunks of 10) and converts them via the latest Currency snapshot rates. Listings indexed less than `POE2_TRADE_MIN_LISTING_AGE_SECONDS` ago (default 30, `0` = off, based on the listing's `indexed` time) are skipped, because fresh underpriced Instant Buyout offers are usually bought within seconds; to keep the sample size, one extra fetch chunk of 10 listings may be requested. The stored/displayed estimate follows `POE2_TRADE_PRICE_METHOD`:

- `trimmed` (default) – interquartile mean (average of the middle 50 %)
- `median`
- `min`

Median and minimum are always returned as additional information.

## Price check

The **Price check** page (`/price-check`) prepares a search and opens it on the official trade site. The server sends nothing to GGG for it: the search runs in the visitor's browser on GGG's page, with their own connection and limits. A search from our page itself is not possible, because GGG does not allow requests from other websites (no CORS headers).

**Paste an item:** copy an item in the game with `Ctrl+C` and paste it on the page. The text names the modifiers and their roll ranges; older texts without them are read as well. The text is read in the browser and never sent to the server. Only the English item text is supported.

- **Values** of the item (armour, evasion, energy shield, damage per second, ...) come from the text. Local modifiers that are already part of them are listed, but start unselected.
- **Totals:** life, resistances, attributes and movement speed are summed up to GGG's pseudo stats, e.g. cold and fire resistance to the total elemental resistance. **Search separately** replaces that sum with the total fire, cold and lightning resistance of the item, **Add up again** goes back.
- **Modifiers:** everything else is searched one by one. Runes, implicits, enchantments and granted skills start unselected. Anointments of amulets and modifiers added by a corruption count as enchantments, like on GGG Trade.
- **The same modifier twice**, e.g. `+10` and `+225 to Stun Threshold`, is one condition with the sum (235). GGG Trade adds them up, also when one of them is desecrated or fractured (checked with its listings; assumed for crafted ones). Searches that already have two conditions for one modifier (older links, tracked items, links of GGG Trade) keep both.
- **Quality on jewellery** strengthens some of the modifiers. The copied text marks them in their header (`— 20% Increased`), but names the values without it: `+16(15-16)%` is shown as `+19%` in the game. The price check counts the strengthened value for limits, totals and the preview, rounded down to the decimals of the modifier, because GGG Trade compares with the shown values (checked with its listings). Older texts without headers do not say which modifiers are strengthened, so their values are taken as they are.
- Uniques are searched by name, normal items by base type and item level, everything else by item class. The base type and the name of the item can be required with one click.
- Only Instant Buyout listings are searched.

**Paste a link of GGG Trade:** the same field reads the address of a search on the official trade site, e.g. from a build guide, so it can be changed and opened again, or saved as a tracked item in the admin area.

- Everything is read from the address in the browser, nothing is requested from GGG. This needs a long link that contains the search (`.../search/poe2/<league>/H4sI...` or `...?q={...}`). A short one (`.../search/poe2/<league>/<id>`) only names a search that is stored at GGG and cannot be read.
- The limits stay as they are in the link (slider at 100 %). The league of the page does not change, because links of guides are often from an older one.
- Filters that are switched off in the link are not taken over, switched off modifiers are listed unselected.
- The editor cannot do everything GGG Trade can. What it leaves out is named in a notice above the editor: requirements, prices, excluded modifiers, broad categories like "any weapon", GGG's other pseudo modifiers, and so on. Modifiers of groups like "2 of 3" are only selected when the search has no other modifiers (**Required modifiers**), otherwise they are listed unselected.

**Search by hand:** start without an item and choose item class, base type, rarity or name.

All ways lead to the same editor:

- **Add modifiers and values:** search GGG's list by words of the English text (e.g. `maximum life`), or add totals, values of the item, item level, quality and sockets. In other languages these names also show the English wording, and both can be searched. At most 30 modifiers and totals per search.
- **Kind:** a modifier of the list can be limited to one kind, e.g. only fractured. "Any explicit modifier" also finds desecrated, fractured and crafted ones.
- **Item name:** with the rarity unique the exact English name (GGG's `name` filter, which knows nothing else), otherwise free text (`term`), which also finds rare items and parts of a name. The random name of a pasted rare item is not searched unless wanted, because it would hide nearly all comparable items.
- **Minimum and maximum** can be set for every entry.
- **Adjust values:** the slider (50-110 %) shifts all limits, including the ones entered by hand; item level, quality and sockets stay. It starts at 100 %, for a pasted item that means as good as yours or better; lower values find more, similar items.
- **Required modifiers:** all selected ones or only some of them.

The info icon at the top of the editor explains the groups and the kinds of modifiers (explicit, implicit, desecrated, ...). The one next to a modifier or total only explains what applies to it, e.g. desecrated and local.

The address keeps the whole editor, so a search can be shared and survives a reload: copy the address of the page. It has the form `#search&class=...&scale=<slider>&f=<id>:<min>:<max>&o=<id>:<min>:<max>&item=<text>`:

- `f` are the selected conditions, `o` the ones that are not selected and `h` hidden ones (the sum of the resistances or its parts), each with its limits.
- `item` is the compressed text of the pasted item, without a `Note:` line. Whoever opens the link sees the item's own values and the full preview, too. A pasted item makes the address about 700 to 1,500 characters long.

The part behind `#` is not sent to the server. Links of the former form (`baseType`, `name`, `rarity`, `minItemLevel`, `minQuality`) still work.

If this server knows a price for the searched item (a recorded unique or currency, or a tracked item), it is shown next to the link. Tracked items with modifiers or values only count when they have exactly the same search.

### Search in the game

**Copy search for the game** turns the conditions of the editor into a text for the search field at vendors and in the stash. Matching items light up there. It is not meant for the market of other players, which has filters of its own.

- **English only:** the game compares the text with the item text, so it has to be set to English.
- **At most 250 characters.** The full wording is used as long as it fits, then every modifier is shortened to a part that no other modifier of GGG's list contains, then minimum values are rounded down (28 to 20, 147 to 140). When that is still too long, the button is disabled.
- **What the game cannot search** is named behind the warning icon next to the button:
  - Damage per second and sockets are left out.
  - The total elemental resistance and modifiers with two values (`Adds # to # Fire Damage`) are only searched for being there, without their value.
  - Other totals and modifiers an item has twice have to be reached by a single modifier, because the game does not add anything up.
  - For modifiers strengthened by [quality](#price-check) the text has a lower minimum, because the game searches the value without it.
  - GGG's list leaves out most plus signs in the middle of a line (`lasts for an additional # second` is `+1 second` in the game). For a pasted item the sign comes from its text. For modifiers chosen by hand or from a link it is only known for `# to ...` and `an additional #`, so the text of another one may not find anything.
  - "At least 2 of 3 modifiers" becomes all of them. "At least one" works.
- The kind of a modifier (e.g. only fractured) is ignored, and a modifier is also found as part of a longer one, e.g. increased armour in "increased Armour and Evasion".

The text consists of terms in quotes that all have to be found, e.g. `"item class: boots" "^\+([3-9]\d|\d\d\d).*maximum life"` for boots with at least 30 life. The game searches the detailed item text, the same that `Ctrl+C` copies, line by line. It cannot compare numbers, so a minimum is written as a pattern of digits.

### Colors and symbols

Every row of the editor and every entry of the modifier list starts with a colored symbol for what it is about: life, mana, defences, fire, cold, lightning, several elements, chaos, damage, critical hits, speed, attributes, skills, or something else. The info window of the editor (**i**) has the legend. The symbols only help to find a modifier and do not change the search. How a modifier got onto the item (rune, desecrated, ...) still stands behind its name.

### Item preview

The price check shows the item like in the game, on wide screens next to the editor below the link to GGG Trade. On narrower ones, and in the admin area, point at the picture next to the item name (tap it on touch screens). The card is the **weakest item the search still finds**:

- Selected values and modifiers have the limits of the search, so they move with the slider. A total is shared by its modifiers: 58 % total elemental resistance of an item with 39 % cold and 34 % fire resistance is shown as 31 % and 27 %.
- Dimmed lines are on the pasted item, but not part of the search. The switch "Only show what is searched" in the card hides them, and also the name and base type while the search does not ask for them. The browser remembers the choice.
- `T1`, `T2`, ... behind a modifier is the [tier](#tiers) of the shown value, so it can be lower than the one of your item. Dimmed lines have the tier of the item.
- Sockets are shown as rings. The same ring in front of a modifier means that it comes from what is in a socket (runes, soul cores, ...), not from the item itself. The item text of the game does not say what is in which socket, or whether one is empty.
- Point at a row of the editor to highlight its line in the card next to it, and the other way round. A total highlights all of its modifiers.
- `#` stands for any value, for conditions without a limit.
- Without a pasted item (a search by hand, or a link from before links contained the item) the card only shows the conditions, totals as one line.

Frame and font only resemble the game. The pictures come from the [RePoE](https://repoe-fork.github.io/poe2/) export. The browser asks this server for them (`/api/item-art`), which loads each one once and stores it ([Item icons](data-providers.md#item-icons)), so RePoE's host sees neither visitors nor their items. Items without a picture get a neutral icon. `shared/data/itemArt.json` lists the picture of every base type and unique; after a patch with new items run `pnpm item:art` once by hand and commit the result.

### Tiers

Once the item class is known, modifiers that exist as prefix or suffix offer their tiers (T1 is the best, like in the game) with value range and required item level.

- **Choosing a tier** sets the limit to the start of its range, so "at least T2" finds T2 and T1. GGG Trade only searches for values: an item can also reach the value with several weaker modifiers, a rune or an implicit.
- **The tier of a pasted item** is shown next to its value. The copied text names the tier, for older texts without it the tier follows from the value. Tiers do not include quality: a ring with `+16%` strengthened to 19 % has the tier of 16 %, also in the preview. Nothing is shown when that is not certain, e.g. for a total of several modifiers.
- **Adding modifiers:** the ones that exist on the item class come first, without a search term as a list of all prefixes and suffixes.
- **No tiers** for uniques, runes, implicits, enchantments, the total elemental resistance (search its parts separately instead), waystones and relics (their values depend on the tier or size of the item), and modifiers that do not roll, e.g. from essences.

`shared/data/modTiers.json` holds the tiers, built from the [RePoE](https://repoe-fork.github.io/poe2/) export. After a patch run `pnpm mod:tiers` by hand, after `pnpm trade:stats`, and commit the result. Modifiers with several stats only count where no modifier has the stat alone.

### Modifier list

`shared/data/tradeStats.json` maps modifier texts to GGG's stat ids. It is part of the repository, so neither the server nor the browser asks GGG for it. After a patch with new modifiers run `pnpm trade:stats` once by hand and commit the result (one request; `--file <stats.json>` reads a saved answer of `/api/trade2/data/stats`). Modifiers missing in the list are named on the page and left out of the search.

GGG lists only one wording per stat, but the game picks the wording by value: `Lose 5 Life per enemy killed` is `Gain # Life per enemy killed` with -5, `Always Poison on Hit` is a chance of 100 %. The script takes these other wordings from the stat descriptions of [RePoE](https://repoe-fork.github.io/poe2/) (`variants` in the file, `--translations <file,...>` reads saved copies).

The bug icon next to a pasted item shows how every modifier was read: the ones that were not recognized with the reason and similar entries of the list, the recognized ones with their GGG ids, and lines skipped as description. **Copy report** copies all of it, with the item text, for a bug report.
