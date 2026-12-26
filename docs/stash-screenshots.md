# Stash screenshots

The portfolio can read the special stash tabs of the game from a screenshot, so amounts do not have to be entered one by one. GGG offers no stash API for Path of Exile 2, so the data comes from a picture you take yourself. The feature is experimental.

The picture is evaluated in your browser and never uploaded. No AI is involved, only image comparison with fixed rules.

## Usage

1. Open a special tab in the game and take a screenshot. Nothing may cover the tab, including tooltips. A full screenshot works as well as a cut-out, as long as the whole tab is visible.
2. Open the portfolio page and paste the picture with Ctrl+V, or choose the file with **From screenshot**.
3. Check the list of added, removed and unchanged items. Numbers can be corrected, and items you deselect keep their former amount.
4. Apply. The message that follows has an **Undo** button.

Supported tabs:

- Currency, essence, delirium, ritual, abyss, expedition, fragments
- Breach: only the catalysts page
- Socketables: all five pages, one screenshot each

## How the recognition works

1. **Find the items.** The game draws a dark blue background behind every item. The app searches the picture for these squares.
2. **Identify the tab.** The positions of all slots are stored for every supported tab. The app tries which arrangement fits the frames in the picture, which also gives the position and size of the tab. Empty tabs are recognized by their frames alone.
3. **Identify the item.** In a special tab every item always lies in the same slot, so the slot gives the name. The icon does not have to be recognized.
4. **Read the amount.** The number in the top left corner is compared digit by digit with stored shapes of the game's digits. Numbers that are not clear are marked, so you can compare them with the picture.

Some tabs have free slots that can hold any item. You choose the item there once, and the app remembers its icon for the next screenshot at the same resolution.

## Added and removed items

The app remembers the last content of every tab per league and compares the next screenshot with it. The first screenshot of a tab is compared with the portfolio, without what is known to lie in other tabs.

The portfolio holds the sum: if an item lies in several tabs, their amounts are added up. A tab you did not photograph again counts with its last known content.

Above the positions table, the stash tab filter shows all positions, one remembered tab, or only the positions that are in no tab. The amounts stay those of the whole portfolio; if an item also lies in another tab, the row names how many are in the chosen one. The filter appears after the first imported screenshot.

The remembered tabs are stored in this browser only (`localStorage`, key `poe2-dashboard:stash-tabs:v1`). Clearing the portfolio or importing a JSON file also forgets the tabs of that league.

## Limits

- Normal stash tabs cannot be read, because items have no fixed slot there. Gems, wombgifts, tablets and trials are not supported.
- Two tabs of the same kind, for example two currency tabs, are not told apart.
- Items without a price in the league are shown but cannot be added.
- It works best at 2560×1440, the resolution the slots and digits were measured at. When the game is less than about 1000 pixels high, every number is marked for checking.
- If GGG changes the arrangement of a tab, its slots have to be updated in the app (`app/utils/stashLayouts.ts`).
- A portfolio holds up to 500 positions from 15 categories.
