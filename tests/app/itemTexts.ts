export const CHEST_TEXT = `Item Class: Body Armours
Rarity: Rare
Gloom Hide
Soldier Cuirass
--------
Quality: +20% (augmented)
Armour: 1748 (augmented)
--------
Requires: Level 65, 121 Str
--------
Sockets: S S S 
--------
Item Level: 80
--------
36% increased Armour, Evasion and Energy Shield (rune)
5% increased maximum Life (rune)
--------
{ Prefix Modifier "Prime" (Tier: 1) — Life }
+250(225-250) to maximum Life
{ Desecrated Prefix Modifier "Encased" (Tier: 5) — Armour }
+188(160-190) to Armour
{ Crafted Prefix Modifier "Thickened" (Tier: 4) — Armour }
77(68-79)% increased Armour
{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }
+39(36-40)% to Cold Resistance
{ Suffix Modifier "of the Titan" (Tier: 1) — Attribute }
+32(31-33) to Strength
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+34(31-35)% to Fire Resistance
`

/** Items copied in the game with Ctrl+Alt+C: every kind of mod, a corruption, a charm and a unique jewel. */
export const EXAMPLE_ITEMS = {
  chest: `Item Class: Body Armours
Rarity: Rare
Gloom Hide
Soldier Cuirass
--------
Quality: +20% (augmented)
Armour: 1453 (augmented)
--------
Requires: Level 65, 121 Str
--------
Sockets: S S S 
--------
Item Level: 80
--------
5% increased maximum Life (rune)
+36% to Lightning Resistance (rune)
--------
{ Prefix Modifier "Prime" (Tier: 1) — Life }
+250(225-250) to maximum Life
{ Desecrated Prefix Modifier "Encased" (Tier: 5) — Armour }
+188(160-190) to Armour
{ Crafted Prefix Modifier "Thickened" (Tier: 4) — Armour }
77(68-79)% increased Armour
{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }
+39(36-40)% to Cold Resistance
{ Suffix Modifier "of the Titan" (Tier: 1) — Attribute }
+32(31-33) to Strength
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+34(31-35)% to Fire Resistance`,
  sword: `Item Class: Two Hand Swords
Rarity: Rare
Sorrow Sever
Greatsword
--------
Quality: +20% (augmented)
Physical Damage: 370-792 (augmented)
Fire Damage: 32-50 (fire)
Critical Hit Chance: 10.72% (augmented)
Attacks per Second: 1.00
--------
Requires: Level 73, 91 (augmented) Str, 33 (augmented) Dex
--------
Sockets: S S 
--------
Item Level: 80
--------
Can have 1 additional Crafted Modifier (rune)
18% increased Physical Damage (rune)
--------
{ Implicit Modifier — Attack }
25% increased Melee Strike Range with this weapon
--------
Grants Skill: Level 18 Blood Pool
--------
{ Prefix Modifier "Tyrannical" (Tier: 2) — Damage, Physical, Attack }
157(155-169)% increased Physical Damage
{ Desecrated Prefix Modifier "Flaming" (Tier: 6) — Damage, Elemental, Fire, Attack }
Adds 32(27-34) to 50(41-52) Fire Damage
{ Crafted Prefix Modifier "Razor-sharp" (Tier: 3) — Damage, Physical, Attack }
Adds 31(21-32) to 50(36-54) Physical Damage
{ Fractured Suffix Modifier "of Blood" (Tier: 1) }
Your Sand Disks are Vampiric — Unscalable Value
Trigger Blood Pool when your Sand Disks expire — Unscalable Value
{ Fractured Suffix Modifier "of Calamity" (Tier: 3) — Attack, Critical }
43(37-46)% increased Critical Hit Chance
{ Crafted Suffix Modifier "of the Essence" (Tier: 1) — Attack }
+3 to Level of all Attack Skills
--------
Fractured Item`,
  gloves: `Item Class: Gloves
Rarity: Rare
Rapture Knuckle
Knightly Mitts
--------
Quality: +20% (augmented)
Armour: 415 (augmented)
--------
Requires: Level 65, 80 Str
--------
Sockets: S 
--------
Item Level: 80
--------
+18% to Lightning Resistance (rune)
--------
{ Prefix Modifier "Frigid" (Tier: 6) — Damage, Elemental, Cold, Attack }
Adds 8(7-8) to 14(12-14) Cold damage to Attacks
{ Prefix Modifier "Chalybeous" (Tier: 1) — Mana }
+115(105-124) to maximum Mana
{ Prefix Modifier "Encased" (Tier: 1) — Armour }
+184(160-190) to Armour
{ Fractured Suffix Modifier "of Padding" (Tier: 2) — Armour, Elemental }
+37(32-37)% of Armour also applies to Elemental Damage
{ Suffix Modifier "of the Tempest" (Tier: 4) — Elemental, Lightning, Resistance }
+27(26-30)% to Lightning Resistance
{ Desecrated Suffix Modifier "of the Lost" (Tier: 6) — Chaos, Resistance }
+5(4-7)% to Chaos Resistance
--------
Fractured Item`,
  boots: `Item Class: Boots
Rarity: Rare
Armageddon Hoof
Dragonscale Boots
--------
Quality: +20% (augmented)
Evasion Rating: 416 (augmented)
--------
Requires: Level 75, 101 Dex
--------
Sockets: S 
--------
Item Level: 82
--------
Drop Blood Ground while moving, dealing 25% of your (rune)
maximum Life per second as Physical Damage (rune)
--------
{ Desecrated Prefix Modifier "Ghost's" (Tier: 6) — Evasion }
42(27-42)% increased Evasion Rating
{ Desecrated Prefix Modifier "Athlete's" (Tier: 1) — Life }
+150(140-159) to maximum Life
{ Desecrated Prefix Modifier "Hellion's" (Tier: 1) — Speed }
35% increased Movement Speed
{ Desecrated Suffix Modifier "of the Cloud" (Tier: 8) — Elemental, Lightning, Resistance }
+6(6-10)% to Lightning Resistance
{ Desecrated Suffix Modifier "of Haast" (Tier: 1) — Elemental, Cold, Resistance }
+44(41-45)% to Cold Resistance
{ Desecrated Suffix Modifier "of the Whelpling" (Tier: 8) — Elemental, Fire, Resistance }
+9(6-10)% to Fire Resistance
--------
Corrupted`,
  ring: `Item Class: Rings
Rarity: Rare
Rift Finger
Ruby Ring
--------
Quality (Life Modifiers): +20% (augmented)
--------
Requires: Level 48
--------
Item Level: 80
--------
{ Implicit Modifier — Elemental, Fire, Resistance }
+22(20-30)% to Fire Resistance
--------
{ Prefix Modifier "Rotund" (Tier: 2) — Life — 20% Increased }
+100(100-119) to maximum Life
{ Prefix Modifier "Razor-sharp" (Tier: 3) — Damage, Physical, Attack }
Adds 7(7-11) to 14(14-20) Physical Damage to Attacks
{ Prefix Modifier "Hoarder's" (Tier: 1) }
19(16-19)% increased Rarity of Items found
{ Suffix Modifier "of the Kaleidoscope" (Tier: 3) — Elemental, Fire, Cold, Lightning, Resistance }
+11(9-11)% to all Elemental Resistances
{ Desecrated Suffix Modifier "of Eviction" (Tier: 4) — Chaos, Resistance }
+14(12-15)% to Chaos Resistance
{ Suffix Modifier "of Vanquishing" (Tier: 2) — Life — 20% Increased }
Gain 31(29-40) Life per enemy killed`,
  helmet: `Item Class: Helmets
Rarity: Unique
Constricting Command
Viper Cap
--------
Evasion Rating: 179
--------
Requires: Level 38, 54 Dex
--------
Sockets: S 
--------
Item Level: 81
--------
{ Corruption Enhancement }
+20(20-30) to Spirit
--------
+75 to maximum Life (rune)
--------
{ Unique Modifier — Life }
+87(80-120) to maximum Life
{ Unique Modifier — Attribute }
+14(10-15) to all Attributes
{ Unique Modifier — Life }
9.8(8-12) Life Regeneration per second
{ Unique Modifier }
Require 3(4-2) fewer enemies to be Surrounded
--------
"Be vigilant, Nezahul! When the serpent is cornered, does it give up?
No... It waits. Then it bites the first hand it finds. 
The danger of numbers is all in your mind!"
- Viper Napuatzi, instructing Royal Commander Nezahul
--------
Corrupted`,
  charm: `Item Class: Charms
Rarity: Magic
Floral Thawing Charm of the Constant
--------
Lasts 3 Seconds
Consumes 40 of 40 Charges on use
Currently has 40 Charges
Grants Immunity to Freeze
--------
Requires: Level 12
--------
Item Level: 25
--------
{ Implicit Modifier }
Used when you become Frozen
--------
{ Prefix Modifier "Floral" (Tier: 7) — Charm, Life }
Recover 42(35-52) Life when Used
{ Suffix Modifier "of the Constant" (Tier: 6) }
25(23-30)% increased Charges gained
--------
Used automatically when condition is met. Can only hold charges while in belt. Refill at Wells or by killing monsters.`,
  jewel: `Item Class: Jewels
Rarity: Unique
Pale Sovereign's Demand
Diamond
--------
Limited to: 1
--------
Item Level: 82
--------
{ Unique Modifier }
Grants Lesser Bewitchment Affinity(...) — Unscalable Value
{ Unique Modifier }
Grants Moderate Enhancement Affinity(...) — Unscalable Value
--------
Her endeavours to halt the Waking Decay demanded blood,
and the nations fell over themselves to answer her call.
Each offering was a new thread to unravel the Flaw of Flesh,
though treading new ground does result in some failures...
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
--------
Note: ~b/o 35 divine`
}
