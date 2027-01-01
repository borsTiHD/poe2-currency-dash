# Armoury

The armoury (`/armoury`) shows the whole gear of a character on one page, laid out like in the game: gear, flasks, charms, jewels and the three weapon sets. You copy the items in the game yourself, the app does not read your character.

Your items never leave the browser. The server only delivers the page and the pictures.

## Adding items

1. Point at an item in the game and press Ctrl+C. The game has to be set to English.
2. Press Ctrl+V anywhere on the page. Without a keyboard, use **Paste item** and its text field.

The item class in the text decides where the item goes:

| Item | Place |
|---|---|
| Armour, belt, amulet, flasks | Its only slot |
| Rings, charms | The first free slot |
| Weapons | Main hand of the open weapon set; a second one-handed weapon goes into the free off hand |
| Shields, bucklers, foci, quivers | Off hand of the open weapon set |
| Jewels | The list below the gear, up to 40 |

A slot you click first takes precedence, as long as the item fits there. That is also how you replace the main hand while the off hand is free. Two-handed weapons dim the off hand, because they need it as well.

If the slot is taken, both items are shown side by side and you choose **Replace** or **Cancel**. Nothing changes before that.

If you paste an item that is already there, the page shows you where it is. In case you really own two of them, the message offers to enter it once more in the next free slot. Clicking a free slot before pasting does the same.

Three charm slots are always shown. Once they are taken, another free one appears, up to six. How many a character really has depends on several things: a quest in act 2 gives one for good, the belt and some other items add more. The page cannot know all of them, so it does not check the number.

## Wishes

Every slot can have a **wish** next to the item you wear: what should go there one day. Item and wish never replace each other. A wish is one of two things:

- **A search.** Its values are the least the item must have ("at least"), an upper limit is named as well.
- **A certain item**, e.g. one a seller has, with its exact values.

Click a slot and choose **Add a wish**. There are four ways:

- **From this item** opens the editor of the price check with the values of your item. Change them and save. The item itself stays as it is.
- **By hand** opens the empty editor with the item class of the slot, also for an empty slot. Weapon slots fit several classes; there the class of the worn weapon is used, or you choose one.
- **Copied item** makes the next item you paste the wish, as it is. An item of another class becomes the wish of its own slot. Not for jewels.
- **Paste the link** of a search on GGG Trade, e.g. from a build guide.

Without choosing **Copied item** first, a pasted item is always meant to be worn. If the slot is taken, **Note as a wish** is one of the answers. Once you have bought a wished item, **Put on** turns it into the worn one and takes its note and cost along; **Undo** brings the old item back.

For links:

- The item class of the search decides the slot. If the link only names a base type or a unique, its class is used. Without either, the slot you clicked before counts, otherwise the page asks for it. It also asks when a wish fits several slots and something is worn in one of them, e.g. which of two rings it is for.
- If the slot already has a wish, both are shown and you choose which one stays.
- What the link asks for and the editor does not know (e.g. a price limit) is named next to the wish until you close the page. It is not part of the wish.
- Only long links that contain the whole search work. Short links only name a number of a search stored at GGG, and the page never asks GGG for it.

A slot with an item and a wish has a small bookmark in its corner. Without an item, the slot shows the wish itself, with a double frame. Wishes for jewels are entries of their own in the list of jewels and do not belong to a certain jewel.

Notes, costs, undo, copies of a set and files work like with items.

### Comparing your item with the wish

Above the wish, the page lists every value and modifier it asks for: what your item has, what is wanted, and whether that is met, e.g. "3 of 4 values met". Conditions that are not selected in the search do not count. If the item has another base type, class, name or rarity than wanted, or is corrupted, that is listed, too.

A wished item is compared by the values the [price check](trade.md#price-check) would select for it. For a unique that is mostly the name, its modifiers are usually not compared.

Some things cannot be judged from the item text. They are **not comparable** and never count as missing:

- A value that is only reached with a rune or a modifier of another kind than the wanted one
- Modifiers the page does not recognize, and unidentified items
- Single attributes next to "to all Attributes", because it is not known how GGG adds them up

## Values of the gear

Below the slots the page adds up what you wear: gear, jewels and the weapon set that is open. Every value opens to show which item gives how much; a click on the item goes to its slot.

**These are only the values on your items.** Passive tree, quests and skills are missing, and increases like "5% increased maximum Life" or "41% increased Armour from Equipped Body Armour" are listed, but not applied. The character window of the game therefore shows other numbers.

How the page counts:

- Runes and other socketed things count. "To all Elemental Resistances" and "to all Attributes" count for every single resistance and attribute.
- Armour, evasion, energy shield and the values of weapons are those the game shows on the item. The modifiers that are part of them are not counted again.
- "Adds 4 to 8 damage" adds up both numbers on their own.
- Quality on jewellery counts with the strengthened value.
- Values of weapons (damage per second, critical hit chance, attacks per second) are never added, two weapons stand next to each other.
- **Other modifiers** holds everything without a total of its own. The same modifier on several items is added up. Modifiers with a condition ("while ...", "if ..."), multipliers ("more", "less"), skills and modifiers that only work on their item or in a radius are only listed.
- **Flasks and charms** have a group of their own, because they only work while you use them.

Lines the page does not recognize, unidentified items and items it cannot read are named above the values.

### With wishes

The switch **with wishes** shows what your gear would give with them: in every slot with a wish, the wish counts instead of the item. Wished jewels are added to your jewels, because they do not replace a certain one.

- A wished item counts with its exact values.
- A search counts with its minimums, and every sum with such a part says "at least". An upper limit alone adds nothing.
- A search for a total elemental resistance only counts there. How it is spread over fire, cold and lightning is open, and the page says so. The same goes for "to all Attributes".
- A search that only asks for some of its conditions ("2 of 4") adds nothing, because it is open which ones.

### Comparing weapon sets

**Compare weapon sets** puts the sets you use next to each other, each with the rest of your gear, and only shows the values that differ. The button appears with at least two sets.

## Requirements

Below the values the page shows the highest level and attributes your items need, which item it is, and what your gear gives of that attribute. It never says whether that is enough: class and passive tree give attributes, too, and the page knows neither.

Other weapon sets that need more are named, because a skill can change to them at any time. If the game marked a requirement as not met when you copied the item, the page says that, too. Searches have no requirements.

## Searching in the gear

The field above the slots finds values, modifiers, names and item types, e.g. `fire res`, `life` or `ring`. All words have to fit one line. `fire res` also finds "to all Elemental Resistances". With the German page, the German names of the values work as well (`feuerres`); the modifiers themselves are always English, and English words have to match from their start.

What fits keeps its color and gets a magnifier, everything else steps back. The lines that fit are marked on the card, too. Below the field you see how many items fit and what they give together. Matches in other weapon sets and in wishes that do not count right now are named there. Esc clears the search.

## Searching on GGG Trade

Every item and wish has these actions:

- **Search on GGG Trade** opens the prepared search on the official site, in the league chosen at the top. Nothing is sent before you click, and never through this server. The search of an item is the same as in the [price check](trade.md#price-check).
- **Copy search for the game** copies a text for the search field of vendors and stash, see [Search in the game](trade.md#search-in-the-game).
- **Copy item text** (items only, also wished ones) gives you the text from the game again.
- **Adjust search** opens the editor of the price check in a side panel. For an item the changes only last while the panel is open, the item itself never changes. For a wish you can keep them with **Save wish**; the class has to fit the slot. A wished item becomes a search that way, the panel tells you before. If you close the panel without saving, a message still offers it for a moment. From there the search can also be opened in the price check.

While the side panel is open, nothing you paste goes into the armoury; the page tells you.

Prices this server knows, e.g. of a unique, are shown below the item.

## Notes, costs and undo

Every item can have a note and what it cost (amount and currency). If the text has a price from a listing (`Note: ~price 10 exalted`), it is offered as the cost, but never entered on its own.

After every change a message with **Undo** stays for ten seconds; only the two latest are shown. Undo takes back that one change and keeps what you did afterwards. If something else lies in the slot by then, nothing is changed and the page tells you.

## Sets

Up to 20 sets, e.g. one per character or one for levelling. The menu next to the selection creates, copies, renames and deletes them.

## Notices

They only point something out and never block anything:

- A quiver in a weapon set without a bow
- A jewel that is limited to a certain number and entered more often

## Storage and files

The sets are stored in this browser only (`localStorage`, key `poe2-dashboard:armoury:v1`). They are gone when you delete the browser data, and the page warns you when the browser could not save. Save them as a file now and then.

The menu saves one set or all sets as a JSON file. Loading a file adds its sets to yours and never replaces any; a name that is taken gets a number. Entries that cannot be read or lie in the wrong slot are left out, and the page says how many. That includes wishes whose search is broken or too long.
