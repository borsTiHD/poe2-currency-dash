# Armoury

The armoury (`/armoury`) shows the whole gear of a character on one page, laid out like in the game: gear, flasks, charms, jewels and the three weapon sets. You copy the items in the game yourself, the app does not read your character.

Your items stay in your browser unless you [share a set](#sharing-a-set) yourself. The server never gets them, it only delivers the page, the pictures and the prices.

## Example set

While your set is empty, the box **How to start** offers **View example set**: a finished character to look at and click through, with costs, a wish and something on the bench. It opens like a [shared set](#sharing-a-set), so your own sets stay as they are, and nothing of it is stored unless you choose **Take over as a new set**. Its address is `/armoury#example`.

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
| Jewels | The list below the gear, up to 40, and up to 40 [wished](#wishes) ones |

A slot you click first takes precedence, as long as the item fits there. That is also how you replace the main hand while the off hand is free. Two-handed weapons dim the off hand, because they need it as well.

If the slot is taken, the page [compares both items](#comparing-before-you-swap) and you decide. Nothing changes before that.

If you paste an item that is already there, the page shows you where it is. In case you really own two of them, the message offers to enter it once more in the next free slot. Clicking a free slot before pasting does the same. If you [edited](#editing-an-item) the item here, your changes stay until you decide otherwise.

If the item has [changed in the game](#the-same-item-with-changes) since, e.g. it has another rune, the page recognizes it and offers to update it.

Three charm slots are always shown. Once they are taken, another free one appears, up to six. How many a character really has depends on several things: a quest in act 2 gives one for good, the belt and some other items add more. The page cannot know all of them, so it does not check the number.

## Comparing before you swap

An item for a taken slot opens the comparison: both cards, what they cost, and below that only the values that differ, with the difference.

**This also works for offers before you buy them.** Point at the item in the seller's hideout or at an NPC, press Ctrl+C and paste it here. The text is the same as for your own items.

You choose one of these answers:

- **Put on** swaps. The old item goes to the bench with its note and cost.
- **To the bench** keeps the new item without wearing it.
- **Note as a wish** makes it the wish of the slot. A jewel goes to the wished jewels.
- **Discard** changes nothing.

### The same item with changes

You put another rune into your boots, corrupted them or raised their quality? Copy them again. The page recognizes the item, also on the bench, and compares it with its former version, wherever that is.

The checkbox **... is the same item as before, only changed** is on then: the new version replaces the old one and keeps its note and cost, and nothing goes to the bench. Switch it off if it really is another item. If you [edited](#editing-an-item) the old one here, it is off at first, because your changes would be gone with it.

- **Rare items** are recognized by name, base type and item level, so also after crafting.
- **Magic and unique items** need the same prefixes, suffixes and unique modifiers, too, because others have the same name.
- **Normal items** have nothing to recognize them by.

For any other item that takes the place of one with a note or a cost, a checkbox offers to **take over** both. It is off at first, and the old item keeps them on the bench.

### Only the item or the whole gear

The switch above the differences chooses what is compared:

- **Only the item:** the two items in this slot.
- **Whole gear:** everything you wear, before and after. For weapons that is their own weapon set. For everything else you choose the set when you use more than one.

The page starts with the whole gear when more than one item goes or the slot was free, otherwise with the item. It keeps your choice until you close the page. Flasks and charms are always compared on their own.

A two-handed weapon needs both hands, so the off hand goes to the bench, too, and the other way round. The page names it, shows its card and adds its cost. If your character can hold both, e.g. because of a passive skill, **Keep** leaves it where it is. Bow and quiver always stay together.

Jewels have no slots, so a pasted jewel is simply added. To compare it, click the jewel you want to replace before you paste. In the comparison you can choose another jewel, or add the new one without replacing any.

### Reading the differences

- The rules are those of [Values of the gear](#values-of-the-gear): only what the items say, without passive tree, quests and skills.
- Green and red only say that one of the named values goes up or down. Other modifiers have no color, because more is not always better. The page never says which item is better, as that depends on your build.
- **New** and **goes away** stand for things that cannot be counted from zero, e.g. a skill or the damage per second of a weapon.
- With a wish that is a search the values are limits ("≥"), and so is the difference. Where even that is not certain it says **open**.
- Lines of the two items the page does not recognize are named. For an unidentified item no differences are shown.

Above the differences the page warns about a few things it knows for certain. It never blocks the swap:

- An item you wear cannot be used any more afterwards, e.g. "Helmet · Gloom Hide (121 Strength needed, 113 left)", or the new item cannot be used. Other weapon sets are checked, too. This needs your [level and attributes](#requirements).
- The new item is only enough for itself once you wear it. The game asks for the requirement before you put it on, so the page says how much is missing for that. "Maybe" means that it is enough if the item it replaces still counts at that moment, which is not known.
- Without your level and attributes the page only knows what the items say: your gear gives less of an attribute that one of them needs, the new item needs more than your items so far, or the game marked a requirement as not met when you copied it. **Copy values from the game** next to it opens the form for your values.
- A resistance falls and is below its maximum afterwards, see [Warning before a swap](#warning-before-a-swap).
- The swap leads to one of the [notices](#notices), e.g. a quiver without a bow.

If the slot has a wish, the comparison also shows whether the new item fulfils it, [condition by condition](#comparing-your-item-with-the-wish).

### Costs

If the text has a price from a listing (`Note: ~price 10 exalted`), it stands next to what your item cost. A checkbox enters it as the cost when you put the item on or on the bench. It is on at first, so the price does not get forgotten; on your own items it is your own asking price, switch it off there or remove the cost later. If the item already has another cost, e.g. on the bench, the checkbox is off, so that cost is not replaced by mistake. Pasted into a free slot there is nothing to compare; the price is entered at once then, by the same rule, and the message names it.

Different currencies are converted into the currency you compare with on the dashboard, or a smaller one if the amounts would be less than 1. That uses **today's rates** of the league chosen at the top, not those of the day you bought something. If a cost, the price or a rate is missing, there is no difference and nothing is guessed. Currencies the page does not know keep the short name of the item text.

## Bench

The bench below the jewels holds the items of a set that you have and do not wear: what you swapped, took off (**To the bench** next to an open item) or kept from an offer. Up to 60 per set; the number next to the headline shows how many there are. When it is full, the page refuses a swap that would need more room, so nothing gets lost.

Click an item there to see it, then:

- **Compare with what I wear** opens the comparison again.
- **Put on** swaps at once. The button names the item that goes.
- **Note as a wish** makes it the [wish](#wishes) of its slot, also from the comparison. It leaves the bench for that and keeps its note and cost; **To the bench** at the wish brings it back. A jewel goes to the wished jewels and replaces none of them.
- Notes, costs, searches and **Remove** work like for worn items.

Copying an item again that lies on the bench never adds it twice. If its text has another price by then, the comparison offers it. Items on the bench do not count in the sums, and the search in the gear does not look there. They are part of copies and files of the set.

If you [edited](#editing-an-item) the item on the bench and copy the real one again, the comparison asks which version counts: **Edited** or **From the game**.

## Wishes

Every slot can have a **wish** next to the item you wear: what should go there one day. Item and wish never replace each other. A wish is one of two things:

- **A search.** Its values are the least the item must have ("at least"), an upper limit is named as well.
- **A certain item**, e.g. one a seller has, with its exact values.

Click a slot and choose **Add a wish**; an empty slot shows the ways at once. There are four:

- **From this item** opens the editor of the price check with the values of your item. Change them and save. The item itself stays as it is.
- **By hand** opens the empty editor with the item class of the slot, also for an empty slot. Weapon slots fit several classes; there the class of the worn weapon is used, or you choose one.
- **Copied item** makes the next item you paste the wish, as it is. An item of another class becomes the wish of its own slot.
- **Paste the link** of a search on GGG Trade. Links to other sites, e.g. to a build guide, cannot be read.

Without choosing **Copied item** first, a pasted item is always meant to be worn. If the slot is taken, **Note as a wish** is one of the answers. Once you have bought a wished item, **Put on** turns it into the worn one and takes its note and cost along. The old item goes to the [bench](#bench).

For links:

- The item class of the search decides the slot. If the link only names a base type or a unique, its class is used. Without either, the slot you clicked before counts, otherwise the page asks for it. It also asks when a wish fits several slots and something is worn in one of them, e.g. which of two rings it is for.
- If the slot already has a wish, both are shown and you choose which one stays. A certain item that goes lies on the [bench](#bench) then, a search is dropped.
- What the link asks for and the editor does not know (e.g. a price limit) is named next to the wish until you close the page. It is not part of the wish.
- Only long links that contain the whole search work. Short links only name a number of a search stored at GGG, and the page never asks GGG for it.

A slot with an item and a wish has a small bookmark in its corner. Without an item, the slot shows the wish itself, with a double frame. Wishes for jewels do not belong to a certain jewel. They stand in a list of their own, **Wished jewels**, below the others, and next to its headline you see whether they [count](#with-wishes) at the moment. Click a worn jewel and choose **Add a wish** to note one.

Notes, costs, undo, copies of a set and files work like with items.

### Comparing your item with the wish

Above the wish, the page lists every value and modifier it asks for: what your item has, what is wanted, and whether that is met, e.g. "3 of 4 values met". Conditions that are not selected in the search do not count. If the item has another base type, class, name or rarity than wanted, or is corrupted, that is listed, too.

A wished item is compared by the values the [price check](trade.md#price-check) would select for it. For a unique that is mostly the name, its modifiers are usually not compared.

A wished jewel belongs to no certain jewel, so you choose the one you wear:

- **A search:** choose a jewel under **Compare with a worn jewel**, and the list appears below it.
- **A certain jewel:** **Compare with what I wear** opens the same [comparison](#comparing-before-you-swap) as for the bench. There you choose the jewel that would go, see the differences for the item or your whole gear, and can swap at once.

Some things cannot be judged from the item text. They are **not comparable** and never count as missing:

- A value that is only reached with a rune or a modifier of another kind than the wanted one
- Modifiers the page does not recognize, and unidentified items
- Single attributes next to "to all Attributes", because it is not known how GGG adds them up

## Values of the gear

Below the gear the page adds up what you wear: gear, jewels and the weapon set that is open. The values stand in four blocks: defence, damage, resistances, and attributes with everything else. Every value opens to show which item gives how much; a click on the item goes to its slot.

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

The switch **with wishes** in the [character bar](#the-character-bar) shows what your gear would give with them: in every slot with a wish, the wish counts instead of the item. Wished jewels are added to your jewels, because they do not replace a certain one.

- A wished item counts with its exact values.
- A search counts with its minimums, and every sum with such a part says "at least". An upper limit alone adds nothing.
- A search for a total elemental resistance only counts there. How it is spread over fire, cold and lightning is open, and the page says so. The same goes for "to all Attributes".
- A search that only asks for some of its conditions ("2 of 4") adds nothing, because it is open which ones.

### Comparing weapon sets

**Compare weapon sets** puts the sets you use next to each other, each with the rest of your gear, and only shows the values that differ. The button appears with at least two sets.

## The character bar

As soon as there is an item, the bar **Character** at the top of the page shows what matters most at a glance:

- The four [resistances](#resistances), each with what is missing up to the maximum or what is over it
- Your level and attributes with what your items [need](#requirements), or only the needs until you enter your values

It also names the weapon set that counts. **Details** opens the calculation, everything that is left out, what other weapon sets are missing, and the items behind the requirements. The number of notes next to it tells you that there is something to read. **Set up character** opens a side panel with everything that is on no item, see [Character](#character).

## Resistances

The page works out what the character window of the game shows: fire, cold, lightning and chaos with everything you wear, your bonuses and the penalty of your area. In the **Details** each part has its own column:

**Total = gear + bonus + rest − penalty**

- **Gear:** the sums of your items for the open weapon set, see [Values of the gear](#values-of-the-gear).
- **Bonus:** permanent bonuses of the campaign and the endgame.
- **Rest:** passive tree and everything else the page cannot know, see [Matching with the game](#matching-with-the-game). Without it the page says **without the passive tree**, and the game shows other values.
- **Penalty:** what the area takes away. The game does not name it anywhere.
- **Total:** what counts, with the value without the maximum in brackets, like in the game, and how much is missing or over.
- **Max:** 75, raised by modifiers like "+1% to Maximum Fire Resistance" and by what you enter, never above 90.

### Character

**Set up character** opens the settings in a side panel. Changes apply at once, and the resistances at the bottom of the panel follow. The bar sums up the settings in one line. They belong to the set, so they are part of its copies and files.

**Progress** sets the penalty. Act 1 to 6 and the endgame can be chosen, the endgame is the default:

| Progress | Area level from | Penalty on fire, cold and lightning |
|---|---|---|
| Act 1 | 1 | 0 |
| Act 2 | 16 | -10 |
| Act 3 | 33 | -20 |
| Act 4 | 45 | -30 |
| Act 5 | 54 | -40 |
| End of act 5 and act 6 | 60 | -50 |
| Endgame | 65 | -60 |

Chaos has no penalty. The penalty depends on the area you are in: in the town of an earlier act the game shows higher values. In the endgame it is the same in the hideout and in a map.

**Permanent bonuses:**

| Bonus | Gives |
|---|---|
| Act 1, Beira of the Rotten Pack | +10% cold |
| Act 2, Sisters of Garukhan | +10% lightning |
| Act 3, Blackjaw | +10% fire |
| Act 4, Halls of the Dead, three trials | each +5% fire, cold or lightning, or +5 Strength, Intelligence or Dexterity |
| Endgame, Vorana's Boon | +5% fire, cold and lightning |

The bonuses of act 1 to 3 are suggested by your progress until you switch one yourself. The trials and Vorana's Boon start off. The passive tree in the game shows which bonuses you really have. Attributes from the trials count for your [attributes](#requirements).

These rules are for version 1.0, checked on January 1, 2027. GGG does not list the steps of the penalty in the patch notes; they come from Path of Building and several guides that agree.

### Matching with the game

1. Check that progress, weapon set, bonuses and the gear on the page are the same as in the game.
2. Open the character window in the game while no flask and no charm is active.
3. Choose **Copy values from the game** in the character bar and type in the numbers. They are also part of **Set up character**. The game shows e.g. `75% (94%)`: the one in brackets matters. The one in front only tells your maximum when it is lower. Level and attributes are in the same form. Every field is optional.

The page subtracts gear and bonuses, adds the penalty back and stores only the rest. So the result stays right when you swap an item or your progress changes. Match again when your passive tree changes. If you change a bonus afterwards, the page asks whether the rest still fits. You can also match only some of the values, or change the rest by hand at **Passive tree and everything else**.

**If an item is red in the game,** the character window leaves out everything on it. The page notices that when you enter level and attributes, too: what you typed in is not enough for the item then. It names the item and leaves it out when it works out the rest, also for the resistances. If you only enter resistances, the page cannot notice it.

Every class starts with at least 7 of each attribute. If less than that is left without the gear, the page asks you to check the numbers and the gear before you store them.

### What does not count

Everything that is not certain is named next to the calculation in the **Details** instead of being added or left out silently:

- Modifiers with a condition, e.g. "+10% to Fire Resistance while on Low Life"
- Flasks, charms and modifiers that work in the radius of a jewel
- Modifiers that set a value, e.g. "Chaos Resistance is zero". The row then only points to the note.
- Lines the page does not recognize, unidentified items, and wishes that name no minimum

With [wishes](#with-wishes) the values are minimums ("≥"), and what is missing is a maximum ("≤").

The page also names resistances that are lower with another weapon set you use, and what will be missing in the next part of the campaign and in the endgame with the gear and bonuses of today.

### Warning before a swap

The [comparison](#comparing-before-you-swap) warns when a swap lowers a resistance and leaves it below the maximum, e.g. "Fire falls from 75 to 57%, 18 below the maximum". It looks at the whole character, also when you only compare the two items, and at your other weapon sets. Without the rest it says that the passive tree is missing. It does not warn when something in the comparison cannot be read or a modifier sets the value.

### Topping up

When fire, cold or lightning is below the maximum, **Top up missing resistances** in the **Details** shows:

- **Free suffixes:** magic and rare items with room for a resistance that is missing and not on them yet.
- **Low tiers:** a missing resistance at least three tiers below the best one the item level allows.

Corrupted, mirrored and sanctified items are left out, and so are fractured modifiers. Whether a modifier is a prefix or a suffix is only known from the text copied in the game. Items without that information are named as not certain.

**Find a replacement** opens a search on GGG Trade for one slot. It asks for what fire, cold and lightning need to reach the maximum without the present item. Chaos and all other values of the item are not part of the search.

## Requirements

Until you enter your values, the [character bar](#the-character-bar) shows the highest level and attributes your items need and what your gear gives. It does not say whether that is enough, because class and passive tree give attributes, too.

Enter level and attributes from the character window, see [Matching with the game](#matching-with-the-game), and the bar shows what you have, e.g. 144 with "121 needed" or "8 missing" below it:

**Attribute = gear + tattoos + rest**

- **Rest** is what gear and tattoos do not explain: class, passive tree and everything else. Only the rest is stored, so the value follows when you swap an item. The page does not know percentages from the passive tree, so it can be off by a few points then.
- An item that is worn counts with its own attributes, like in the game. If it is still not enough, its attributes do not count, and other items can fall with it, see [Items you cannot use](#items-you-cannot-use).
- Every weapon set is checked on its own. Items that cannot be used with another one are named with the number of the set.
- The bar says "uncertain" when something changes attributes or requirements by an amount the page cannot tell, e.g. "10% increased Strength", "Equipment has no Attribute Requirements", two weapons that both need two hands, an unidentified item, or a wish that only names minimums.
- Skill and support gems have requirements of their own, which the page does not know.

The **Details** also name the items with the highest requirements.

Other weapon sets that need more are named there, because a skill can change to them at any time, unless your values are enough for them. If the game marked a requirement as not met when you copied the item, the page says that, too, as long as you have not entered the value. Searches have no requirements.

### Items you cannot use

In the game an item turns red when its requirements are not met any more, and nothing on it works. Once you have entered your level and attributes, the page shows that, too:

- **Slot:** red frame, gray picture and a ban sign. An item that is only out with another weapon set is not marked there.
- **Open item:** what is missing, e.g. "101 Dexterity needed, you have 90". If it would be enough with the attributes of another item that is out itself, that one is named.
- **Character bar:** all of these items with their reasons, also for the other weapon sets.

Level and attributes leave these items out, like the character window. The resistances and the [values of the gear](#values-of-the-gear) go on counting them, so you see what they give once you can use them. Both places say so.

An item that is only enough with its own attributes can be used. Its panel says what would be missing to put it on again after you take it off. Without your values the page never calls an item unusable, and neither does it when something is [uncertain](#requirements).

## Searching in the gear

The field above the slots finds values, modifiers, names and item types, e.g. `fire res`, `life` or `ring`. All words have to fit one line. `fire res` also finds "to all Elemental Resistances". With the German page, the German names of the values work as well (`feuerres`); the modifiers themselves are always English, and English words have to match from their start.

What fits keeps its color and gets a magnifier, everything else steps back. The lines that fit are marked on the card, too. Below the field you see how many items fit and what they give together. Matches in other weapon sets and in wishes that do not count right now are named there.

The [bench](#bench) is searched, too: what fits is marked there in the same way, and the line below the field says how many items of the bench fit. They are never part of the sums. So with a full bench, `boots` or `cold res` shows at a glance what you still have for a slot.

Esc clears the search.

## Searching on GGG Trade

Every item and wish can be searched for:

- **Search on GGG Trade** opens the prepared search on the official site, in the league chosen at the top. Nothing is sent before you click, and never through this server. The search of an item is the same as in the [price check](trade.md#price-check).
- **Adjust search**, the small button right next to it, opens the editor of the price check in a side panel. The changes only last while the panel is open, the item itself never changes; to change that, use [Edit item](#editing-an-item).
- **Adjust wish** takes its place at a wish, because there you can keep the changes with **Save wish**; the class has to fit the slot. A wished item becomes a search that way, the panel tells you before. If you close the panel without saving, a message still offers it for a moment.

From the side panel the search can also be opened in the price check. While it is open, nothing you paste goes into the armoury; the page tells you.

The menu **⋯** at the top of the panel has the texts for the game:

- **Copy item text** (items only, also wished ones) gives you the text from the game again.
- **Search text for the game** opens a window with a text for the search field of vendors and stash, how long it is and what it cannot search the same way, see [Search in the game](trade.md#search-in-the-game).

Prices this server knows, e.g. of a unique, are shown below the item.

## Editing an item

**Edit item**, the pencil at the top of an open item, changes your entry, e.g. to see what a better roll or another modifier would do for your sums and resistances. It works for worn items, jewels, the bench and wished items. A search has no values of its own, it has **Adjust wish** instead. The item in the game stays as it is, of course.

In the side panel you can:

- change the values of modifiers, either by typing them or by choosing a tier, which enters the lowest value of that tier,
- remove modifiers and bring them back as long as the panel is open,
- add modifiers. Those of the item class come first, with prefix or suffix and their tiers,
- change the values in the head of the item, e.g. armour, evasion, energy shield or damage. They take whole numbers, except where the game has decimals, e.g. attacks per second or critical hit chance.

**Save item** stores the changes, with **Undo**. If you close the panel without saving, a message still offers it for a moment. While it is open, nothing you paste goes into the armoury.

**The page does not recalculate the item.** The game computes armour or damage from the base type, the quality and the modifiers, the page only reads the result. If you change `77% increased Armour`, the armour above it stays the same until you enter it. The page names the values this concerns, and the hint goes away once you have entered them.

**Quality on jewellery:** enter the value the game shows, so the one with the quality. Not every number is possible that way; then the next lower one is entered and the page tells you.

**What the page writes:** an item text like the one from the game, in which only the changed lines differ. If a value no longer fits the tier or the range of its modifier, the name, tier and range are left out instead of claiming something wrong. The page does not check whether such an item can exist.

An edited item has a pencil and the words "Edited by hand" on its card, in its slot (as a tooltip), on the bench and in the comparison. Next to the card you see what differs from the original. **Reset to the original** brings back the text from the game; the note and the costs stay. If you change everything back by hand, the mark disappears by itself.

If you copy the real item again, your changes are never lost silently: for a worn item, a jewel or a wish the message offers **Take the original**, for an item on the bench the comparison asks which version counts.

## Notes, costs and undo

Every item can have a note and what it cost (amount and currency). If the text has a price from a listing, it becomes the cost when you put the item on, see [Costs](#costs). Where it did not, e.g. at a wish, a button next to the item offers it. Both move along when the item goes to the bench and back.

**Spent** below the bench adds up what the worn items cost, with all weapon sets and jewels. Wishes do not count. What the items on the bench cost stands apart below it. Different currencies are converted with [today's rates](#costs); if one has no rate, only the sums per currency are shown.

After every change a message with **Undo** stays for ten seconds; only the two latest are shown. With a mouse they lie on top of each other, point at them to see both. Undo takes back that one change and keeps what you did afterwards, e.g. a new note. If one of its items has moved on by then, or something else lies in its slot, nothing is changed and the page tells you.

## Sets

Up to 20 sets, e.g. one per character or one for levelling. The menu next to the selection creates, copies, renames and deletes them.

## Sharing a set

**Share set** in the same menu makes a link that contains the whole set. Whoever opens it sees your gear with its cards, sums and resistances. There is no upload and no short link: everything is in the part of the address behind `#`, which browsers never send to the server. So the link works as long as this site does, and **nobody can take it back or change it later**. Whoever has it can read everything in it.

Before you copy it, the page lists what is inside:

| Always | Only when you switch it on |
|---|---|
| Name of the set, worn items of all weapon sets, jewels, wishes, open weapon set, settings of the [character](#character) | Notes, costs, bench |

Without **Costs and prices** the price of a listing (`Note: ~price ...`) is removed from the item texts, too. Items you [edited](#editing-an-item) are marked as edited, but the original is not part of the link. The switches start off every time. A set with nothing but a bench cannot be shared.

**How long is the link?** The page shows it. For a full set of 16 items in three weapon sets, 3 jewels, 3 wishes and a character it measured about 6,500 characters, with notes, costs and two items on the bench about 6,900. A single item is about 700. Messages on Discord hold 2,000 characters, so a full set does not fit there. **Save as a file** gives you the same content as a JSON file to attach; it is opened with **Load from a file** in the menu. The file option there (**Save set as a file**) is your own backup and always contains everything.

Very large sets with a full bench of long items can exceed what a link may hold (1 million characters), and very old browsers cannot pack one. The page says so and offers the file.

### Opening a shared set

A link opens the set only to look at, marked as **View only**. You can click items, switch the weapon set, count the wishes, search in it and open searches on GGG Trade. Nothing of it is stored, and your own sets stay as they are. Pasting an item does nothing there, the page tells you why. Only the league at the top is your usual setting for the whole site.

- **Take over as a new set** adds it to your sets, with **Undo**. It never replaces one of yours. With 20 sets you have to delete one first.
- **Back to my sets** removes the link from the address. The back button of the browser shows the shared set again.

If a link is cut off, damaged, too long or from a newer version of the site, the page says which of these it is. Every part of a link is checked like a file: entries that cannot be read are left out, and the page says how many.

## Notices

They only point something out and never block anything:

- A quiver in a weapon set without a bow
- A jewel that is limited to a certain number and entered more often

## Storage and files

The sets are stored in this browser only (`localStorage`, key `poe2-dashboard:armoury:v1`). They are gone when you delete the browser data, and the page warns you when the browser could not save. Save them as a file now and then. To show a set to somebody else, use [a link](#sharing-a-set).

The menu saves one set or all sets as a JSON file. Loading a file adds its sets to yours and never replaces any; a name that is taken gets a number. Entries that cannot be read or lie in the wrong slot are left out, and the page says how many. That includes wishes whose search is broken or too long, and everything on the bench that is not an item for a character. Your own files also contain the originals of [edited items](#editing-an-item), so you can still reset them after loading.
