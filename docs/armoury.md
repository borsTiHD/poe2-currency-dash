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

A link of GGG Trade contains a search and no item, so it cannot be entered. It can be opened in the price check.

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

The menu saves one set or all sets as a JSON file. Loading a file adds its sets to yours and never replaces any; a name that is taken gets a number. Entries that cannot be read or lie in the wrong slot are left out, and the page says how many.
