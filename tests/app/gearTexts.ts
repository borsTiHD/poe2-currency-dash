/** Gear copied in the game with Ctrl+C (2027-01-01), unchanged: jewellery with quality, an anointment, flasks, quivers, jewels and shields. */
export const GEAR_ITEMS = {
  qualityRing: `Item Class: Rings
Rarity: Rare
Oblivion Knot
Prismatic Ring
--------
Quality (Cold Modifiers): +20% (augmented)
--------
Requires: Level 54
--------
Item Level: 81
--------
{ Implicit Modifier — Elemental, Fire, Cold, Lightning, Resistance — 20% Increased }
+7(7-10)% to all Elemental Resistances
--------
{ Prefix Modifier "Chalybeous" (Tier: 4) — Mana }
+105(105-124) to maximum Mana
{ Prefix Modifier "Incinerating" (Tier: 3) — Damage, Elemental, Fire, Attack }
Adds 15(13-19) to 30(27-32) Fire damage to Attacks
{ Prefix Modifier "Virile" (Tier: 1) — Life }
+123(120-139) to maximum Life
{ Suffix Modifier "of the Remora" (Tier: 1) — Life, Physical, Attack }
Leech 7.41(7-7.9)% of Physical Attack Damage as Life
{ Desecrated Suffix Modifier "of the Lost" (Tier: 6) — Chaos, Resistance }
+4(4-7)% to Chaos Resistance
{ Suffix Modifier "of the Rainbow" (Tier: 1) — Elemental, Fire, Cold, Lightning, Resistance — 20% Increased }
+16(15-16)% to all Elemental Resistances`,
  uniqueBelt: `Item Class: Belts
Rarity: Unique
Ryslatha's Coil
Ornate Belt
--------
Requires: Level 31
--------
Item Level: 80
--------
{ Implicit Modifier — Charm }
10(15-10)% reduced Charm Charges used
{ Implicit Modifier — Charm }
Has 2(1-2) Charm Slots
--------
{ Unique Modifier — Life }
+92(80-100) to maximum Life
{ Unique Modifier — Life }
45(30-50)% increased Flask Life Recovery rate
{ Unique Modifier — Damage, Physical, Attack }
31(30-40)% more maximum Physical Attack Damage
{ Unique Modifier — Damage, Physical, Attack }
30% less minimum Physical Attack Damage
--------
All creatures have the potential for greatness or unequivocal failure.`,
  rareBelt: `Item Class: Belts
Rarity: Rare
Invasion Bond
Fine Belt
--------
Requires: Level 62
--------
Item Level: 62
--------
{ Implicit Modifier }
Flasks gain 0.27(0.25-0.33) charges per Second
{ Implicit Modifier — Charm }
Has 1(1-2) Charm Slot
--------
{ Prefix Modifier "Robust" (Tier: 5) — Life }
+91(80-99) to maximum Life
{ Prefix Modifier "Progressive" (Tier: 3) — Charm }
16(16-21)% increased Charm Effect Duration
{ Prefix Modifier "Lush" (Tier: 5) }
Flasks gain 0.32(0.3-0.35) charges per Second
{ Suffix Modifier "of the Yeti" (Tier: 5) — Elemental, Cold, Resistance }
+22(21-25)% to Cold Resistance
--------
Note: ~b/o 10 exalted`,
  normalBelt: `Item Class: Belts
Rarity: Normal
Heavy Belt
--------
Requires: Level 50
--------
Item Level: 80
--------
{ Implicit Modifier }
30(20-30)% increased Stun Threshold
{ Implicit Modifier — Charm }
Has 2(1-2) Charm Slots
--------
Note: ~b/o 3 chaos`,
  anointedAmulet: `Item Class: Amulets
Rarity: Rare
Viper Clasp
Lapis Amulet
--------
Requires: Level 57
--------
Item Level: 83
--------
{ Enhancement }
Allocates Bestial Rage
--------
{ Implicit Modifier — Attribute }
+12(10-15) to Intelligence
--------
{ Prefix Modifier "Marchioness'" (Tier: 2) }
+46(43-46) to Spirit
{ Prefix Modifier "Consistent" (Tier: 4) — Attack }
+124(124-167) to Accuracy Rating
{ Crafted Prefix Modifier "Essences" (Tier: 1) }
23(20-30)% increased Global Armour, Evasion and Energy Shield
{ Suffix Modifier "of Dueling" (Tier: 2) — Attack }
+2 to Level of all Melee Skills
{ Suffix Modifier "of the Sage" (Tier: 3) — Attribute }
+27(25-27) to Intelligence
{ Desecrated Suffix Modifier "of the Squall" (Tier: 7) — Elemental, Lightning, Resistance }
+14(11-15)% to Lightning Resistance`,
  spiritAmulet: `Item Class: Amulets
Rarity: Rare
Beast Charm
Solar Amulet
--------
Requires: Level 63
--------
Item Level: 80
--------
{ Implicit Modifier }
+13(10-15) to Spirit
--------
{ Prefix Modifier "Hunter's" (Tier: 2) — Attack }
+322(237-346) to Accuracy Rating
{ Prefix Modifier "Glowing" (Tier: 7) — Energy Shield }
+31(25-33) to maximum Energy Shield
{ Suffix Modifier "of Nirvana" (Tier: 1) — Mana }
61(60-69)% increased Mana Regeneration Rate
{ Suffix Modifier "of Variegation" (Tier: 3) — Elemental, Fire, Cold, Lightning, Resistance }
+14(12-14)% to all Elemental Resistances
--------
Note: ~b/o 10 exalted`,
  magicAmulet: `Item Class: Amulets
Rarity: Magic
Resolute Stellar Amulet of the Walrus
--------
Requires: Level 40
--------
Item Level: 75
--------
{ Implicit Modifier — Attribute }
+6(5-7) to all Attributes
--------
{ Prefix Modifier "Resolute" (Tier: 5) — Energy Shield }
25(21-26)% increased maximum Energy Shield
{ Suffix Modifier "of the Walrus" (Tier: 4) — Elemental, Cold, Resistance }
+28(26-30)% to Cold Resistance
--------
Note: ~b/o 1 exalted`,
  rareQuiver: `Item Class: Quivers
Rarity: Rare
Chimeric Hail
Primed Quiver
--------
Requires: Level 60
--------
Item Level: 82
--------
{ Implicit Modifier — Attack, Speed }
8(7-10)% increased Attack Speed
--------
{ Prefix Modifier "Rapid" (Tier: 2) — Speed }
33(31-35)% increased Projectile Speed
{ Prefix Modifier "Amazon's" (Tier: 1) — Attack }
+544(451-550) to Accuracy Rating
{ Suffix Modifier "of Mastery" (Tier: 2) — Attack, Speed }
11(11-13)% increased Attack Speed
{ Suffix Modifier "of the Falcon" (Tier: 5) — Attribute }
+18(17-20) to Dexterity
--------
Can only be equipped if you are wielding a Bow.
--------
Note: ~b/o 1 chaos`,
  talisman: `Item Class: Talismans
Rarity: Rare
Soul Duty
Fang Talisman
--------
Physical Damage: 94-155 (augmented)
Cold Damage: 52-66 (cold)
Critical Hit Chance: 8.00%
Attacks per Second: 1.20
--------
Requires: Level 77, 71 (augmented) Str, 54 (augmented) Int
--------
Item Level: 82
--------
{ Implicit Modifier — Damage, Minion }
Minions deal 49(30-50)% increased Damage
--------
{ Prefix Modifier "Glaciated" (Tier: 4) — Damage, Elemental, Cold, Attack }
Adds 52(42-53) to 66(64-81) Cold Damage
{ Prefix Modifier "Gleaming" (Tier: 5) — Damage, Physical, Attack }
Adds 20(13-20) to 31(23-34) Physical Damage
{ Suffix Modifier "of Legend" (Tier: 1) — Life }
Gain 70(69-84) Life per enemy killed
{ Suffix Modifier "of the Gladiator" (Tier: 2) }
Causes 61(61-70)% increased Stun Buildup
{ Suffix Modifier "of Power" (Tier: 1) }
44(30-50)% chance when you gain a Power Charge to gain an additional Power Charge
--------
Note: ~b/o 1 chaos`,
  magicQuiver: `Item Class: Quivers
Rarity: Magic
Tempered Primed Quiver of Valour
--------
Requires: Level 52
--------
Item Level: 80
--------
{ Implicit Modifier — Attack, Speed }
10(7-10)% increased Attack Speed
--------
{ Prefix Modifier "Tempered" (Tier: 2) — Damage, Physical, Attack }
Adds 14(10-15) to 18(18-26) Physical Damage to Attacks
{ Suffix Modifier "of Valour" (Tier: 1) — Life }
Gain 44(41-53) Life per enemy killed
--------
Can only be equipped if you are wielding a Bow.
--------
Note: ~b/o 1 chaos`,
  manaFocus: `Item Class: Foci
Rarity: Magic
Aqua Oracular Focus of Elation
--------
Energy Shield: 54
--------
Requires: Level 61, 86 (unmet) Int
--------
Item Level: 65
--------
{ Prefix Modifier "Aqua" (Tier: 6) — Mana }
+76(65-79) to maximum Mana
{ Suffix Modifier "of Elation" (Tier: 4) — Mana }
31(30-39)% increased Mana Regeneration Rate`,
  castFocus: `Item Class: Foci
Rarity: Magic
Druidic Focus of Talent
--------
Energy Shield: 62
--------
Requires: Level 65, 91 (unmet) Int
--------
Item Level: 65
--------
{ Suffix Modifier "of Talent" (Tier: 6) — Caster, Speed }
10(9-12)% increased Cast Speed`,
  normalLifeFlask: `Item Class: Life Flasks
Rarity: Normal
Ultimate Life Flask
--------
Recovers 920 Life over 3 Seconds
Consumes 10 of 75 Charges on use
Currently has 75 Charges
--------
Requires: Level 60
--------
Item Level: 65
--------
Right click to drink. Can only hold charges while in belt. Refill at Wells or by killing monsters.`,
  magicLifeFlask: `Item Class: Life Flasks
Rarity: Magic
Bubbling Ultimate Life Flask of the Practitioner
--------
Quality: +20% (augmented)
Recovers 1104 (augmented) Life over 3 Seconds
Consumes 8 (augmented) of 75 Charges on use
Currently has 75 Charges
--------
Requires: Level 60
--------
Item Level: 67
--------
{ Prefix Modifier "Bubbling" (Tier: 1) }
30(28-30)% of Recovery applied Instantly
{ Suffix Modifier "of the Practitioner" (Tier: 5) }
18(20-18)% reduced Charges per use
--------
Right click to drink. Can only hold charges while in belt. Refill at Wells or by killing monsters.`,
  uniqueManaFlask: `Item Class: Mana Flasks
Rarity: Unique
Uhtred's Chalice
Transcendent Mana Flask
--------
Recovers 881 (augmented) Mana over 11,70 (augmented) Seconds
Consumes 10 of 30 (augmented) Charges on use
Currently has 30 Charges
--------
Requires: Level 50
--------
Item Level: 82
--------
{ Unique Modifier }
209(200-300)% increased Amount Recovered
{ Unique Modifier }
70% reduced Recovery rate
{ Unique Modifier }
60(60-50)% reduced maximum Charges
{ Unique Modifier — Life }
Lose 5% Life per second while you have no Runic Ward during Effect
{ Unique Modifier — Mana }
Mana Recovery from Flasks can Overflow maximum Mana during Effect — Unscalable Value
--------
Uhtred drank. Verisium burned through his veins.
He gazed at death's face. With all his strength,
he turned instead to the stars, and witnessed Truth.
--------
Right click to drink. Can only hold charges while in belt. Refill at Wells or by killing monsters.`,
  magicManaFlask: `Item Class: Mana Flasks
Rarity: Magic
Hearty Ultimate Mana Flask
--------
Recovers 310 Mana over 2 (augmented) Seconds
Consumes 10 of 75 Charges on use
Currently has 75 Charges
--------
Requires: Level 60
--------
Item Level: 65
--------
{ Prefix Modifier "Hearty" (Tier: 4) }
53(51-55)% increased Recovery rate
--------
Right click to drink. Can only hold charges while in belt. Refill at Wells or by killing monsters.`,
  corruptedJewel: `Item Class: Jewels
Rarity: Unique
Heart of the Well
Diamond
--------
Limited to: 1
--------
Item Level: 83
--------
{ Desecrated Unique Modifier — Armour }
41(40-60)% increased Armour from Equipped Body Armour
{ Desecrated Unique Modifier — Damage, Elemental, Lightning }
17(15-25)% chance for Lightning Damage with Hits to be Lucky
{ Desecrated Unique Modifier — Life }
2(2-3)% of Damage taken Recouped as Life
{ Desecrated Unique Modifier }
3(2-3)% increased Cooldown Recovery Rate
--------
Countless souls scream in agonising harmony,
forever sinking under the weight of the newly dead.
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
--------
Corrupted`,
  affinityJewel: `Item Class: Jewels
Rarity: Unique
Pale Sovereign's Demand
Diamond
--------
Limited to: 1
--------
Item Level: 82
--------
{ Unique Modifier }
Grants Lesser Vitae Affinity(...) — Unscalable Value
{ Unique Modifier }
Grants Moderate Charged Affinity(...) — Unscalable Value
--------
Her endeavours to halt the Waking Decay demanded blood,
and the nations fell over themselves to answer her call.
Each offering was a new thread to unravel the Flaw of Flesh,
though treading new ground does result in some failures...
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.`,
  rareJewel: `Item Class: Jewels
Rarity: Rare
Rapture Eye
Ruby
--------
Item Level: 67
--------
{ Prefix Modifier "Rallying" (Tier: 1) }
Banner Skills have 11(9-12)% increased Area of Effect
{ Prefix Modifier "Angry" (Tier: 1) }
+1(1-2) to Maximum Rage
{ Crafted Prefix Modifier "Sharpened" (Tier: 1) — Damage, Physical }
8(8-12)% increased Global Physical Damage
{ Suffix Modifier "of Stunning" (Tier: 1) }
18(12-18)% increased Stun Buildup
{ Suffix Modifier "of Potency" (Tier: 1) — Damage, Critical }
12(12-18)% increased Critical Damage Bonus
--------
Place into an allocated Jewel Socket on the Passive Skill Tree. Right click to remove from the Socket.
--------
Corrupted`,
  magicTarge: `Item Class: Targes
Rarity: Magic
Legend's Mammoth Targe
--------
Block chance: 25%
Armour: 218 (augmented)
Evasion Rating: 199 (augmented)
--------
Requires: Level 65, 50 Str, 50 Dex
--------
Item Level: 68
--------
Grants Skill: Parry
--------
{ Prefix Modifier "Legend's" (Tier: 2) — Armour, Evasion }
95(92-100)% increased Armour and Evasion
--------
Note: ~b/o 1 transmute`,
  rareTarge: `Item Class: Targes
Rarity: Rare
Damnation Barrier
Mosaic Targe
--------
Block chance: 25%
Armour: 100 (augmented)
Evasion Rating: 90 (augmented)
--------
Requires: Level 54, 31 (augmented) Str, 31 (augmented) Dex
--------
Item Level: 72
--------
Grants Skill: Parry
--------
{ Prefix Modifier "Captain's" (Tier: 6) }
6(6-13)% increased Armour and Evasion
+10(8-13) to Stun Threshold
{ Suffix Modifier "of the Talented" (Tier: 3) }
25% reduced Attribute Requirements
{ Suffix Modifier "of Corundum Skin" (Tier: 2) }
+225(207-253) to Stun Threshold
--------
Note: ~b/o 1 transmute`,
  crestShield: `Item Class: Crest Shields
Rarity: Rare
Storm Fend
Stoic Crest Shield
--------
Block chance: 25%
Armour: 104 (augmented)
Energy Shield: 33 (augmented)
--------
Requires: Level 54, 42 Str, 42 Int
--------
Item Level: 68
--------
Grants Skill: Raise Shield
--------
{ Prefix Modifier "Blessed" (Tier: 7) — Armour, Energy Shield }
+10(9-16) to Armour
+6(5-8) to maximum Energy Shield
{ Prefix Modifier "Hale" (Tier: 11) — Life }
+18(10-19) to maximum Life
{ Suffix Modifier "of Adamantite Skin" (Tier: 3) }
+166(164-206) to Stun Threshold
{ Suffix Modifier "of the Furnace" (Tier: 4) — Elemental, Fire, Resistance }
+28(26-30)% to Fire Resistance
--------
Note: ~b/o 1 aug`,
  socketedBuckler: `Item Class: Bucklers
Rarity: Rare
Miracle Rook
Array Buckler
--------
Quality: +10% (augmented)
Block chance: 23% (augmented)
Evasion Rating: 149 (augmented)
--------
Requires: Level 59, 83 Dex
--------
Sockets: S 
--------
Item Level: 69
--------
Grants Skill: Parry
--------
{ Prefix Modifier "Steadfast" (Tier: 3) }
17(15-19)% increased Block chance
{ Suffix Modifier "of Deflecting" (Tier: 6) — Evasion }
Gain Deflection Rating equal to 11(8-11)% of Evasion Rating
{ Suffix Modifier "of the Thunderhead" (Tier: 5) — Elemental, Lightning, Resistance }
+24(21-25)% to Lightning Resistance
{ Suffix Modifier "of the Walrus" (Tier: 4) — Elemental, Cold, Resistance }
+29(26-30)% to Cold Resistance
--------
Note: ~b/o 3 exalted`,
  thornsBuckler: `Item Class: Bucklers
Rarity: Rare
Damnation Emblem
Gutspike Buckler
--------
Block chance: 20%
Evasion Rating: 163
--------
Requires: Level 70, 69 (augmented) Dex
--------
Item Level: 71
--------
Grants Skill: Parry
--------
{ Prefix Modifier "Pointed" (Tier: 4) — Damage, Physical }
25(24-35) to 39(36-53) Physical Thorns damage
{ Suffix Modifier "of the Skilled" (Tier: 2) }
30% reduced Attribute Requirements
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+35(31-35)% to Fire Resistance
{ Suffix Modifier "of Thick Skin" (Tier: 10) }
+9(6-11) to Stun Threshold
--------
Note: ~b/o 1 aug`
}

/** Two swords of the same unique with different values, as a character wears them. */
export const TWIN_SWORDS = {
  first: `Item Class: One Hand Swords
Rarity: Unique
Greentusk
Sanctuary Sword
--------
Physical Damage: 19-36 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.59 (augmented)
--------
Requires: Level 10, 9 (augmented) Str, 12 (augmented) Dex
--------
Item Level: 67
--------
{ Implicit Modifier }
Parried lasts for an additional +1(1-2) second
--------
{ Unique Modifier — Damage, Physical, Attack }
Adds 9(8-12) to 19(14-20) Physical Damage
{ Unique Modifier — Attack, Speed }
10(10-15)% increased Attack Speed
{ Unique Modifier — Attribute }
+15(10-20) to Dexterity
{ Unique Modifier }
Engage applies Parried on Hit while in Off-hand
Hits do not remove the Parried Debuff while in your Main Hand
All Hits count as Consuming the Parried Debuff while in your Main Hand — Unscalable Value
--------
"By the green tusks of Gorthir were the Eternal dogs repelled,
sent scurrying back to Sarn with their tails between their legs...
or else left to feed the soil they dared sully with their conquest."
- Thane Rigwald`,
  second: `Item Class: One Hand Swords
Rarity: Unique
Greentusk
Sanctuary Sword
--------
Physical Damage: 22-32 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.65 (augmented)
--------
Requires: Level 10, 9 (augmented) Str, 12 (augmented) Dex
--------
Item Level: 80
--------
{ Implicit Modifier }
Parried lasts for an additional +2(1-2) seconds
--------
{ Unique Modifier — Damage, Physical, Attack }
Adds 12(8-12) to 15(14-20) Physical Damage
{ Unique Modifier — Attack, Speed }
14(10-15)% increased Attack Speed
{ Unique Modifier — Attribute }
+12(10-20) to Dexterity
{ Unique Modifier }
Engage applies Parried on Hit while in Off-hand
Hits do not remove the Parried Debuff while in your Main Hand
All Hits count as Consuming the Parried Debuff while in your Main Hand — Unscalable Value
--------
"By the green tusks of Gorthir were the Eternal dogs repelled,
sent scurrying back to Sarn with their tails between their legs...
or else left to feed the soil they dared sully with their conquest."
- Thane Rigwald`
}
