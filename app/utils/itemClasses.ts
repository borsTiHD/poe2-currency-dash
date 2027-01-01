export type ItemSlotKind = 'armour' | 'weapon' | 'other'

/** Item classes of the copied item text -> category filter of GGG Trade. */
const TRADE_CATEGORIES: Record<string, string> = {
  'Claws': 'weapon.claw',
  'Daggers': 'weapon.dagger',
  'One Hand Swords': 'weapon.onesword',
  'One Hand Axes': 'weapon.oneaxe',
  'One Hand Maces': 'weapon.onemace',
  'Spears': 'weapon.spear',
  'Flails': 'weapon.flail',
  'Two Hand Swords': 'weapon.twosword',
  'Two Hand Axes': 'weapon.twoaxe',
  'Two Hand Maces': 'weapon.twomace',
  'Quarterstaves': 'weapon.warstaff',
  'Talismans': 'weapon.talisman',
  'Bows': 'weapon.bow',
  'Crossbows': 'weapon.crossbow',
  'Wands': 'weapon.wand',
  'Sceptres': 'weapon.sceptre',
  'Staves': 'weapon.staff',
  'Fishing Rods': 'weapon.rod',
  'Traps': 'weapon.trap',
  'Helmets': 'armour.helmet',
  'Body Armours': 'armour.chest',
  'Gloves': 'armour.gloves',
  'Boots': 'armour.boots',
  'Quivers': 'armour.quiver',
  'Shields': 'armour.shield',
  'Tower Shields': 'armour.towershield',
  'Targes': 'armour.targe',
  'Crest Shields': 'armour.crestshield',
  'Foci': 'armour.focus',
  'Bucklers': 'armour.buckler',
  'Amulets': 'accessory.amulet',
  'Belts': 'accessory.belt',
  'Rings': 'accessory.ring',
  'Jewels': 'jewel',
  'Life Flasks': 'flask.life',
  'Mana Flasks': 'flask.mana',
  'Charms': 'flask.charm',
  'Waystones': 'map.waystone',
  'Tablet': 'map.tablet',
  'Relics': 'sanctum.relic'
}

/** Item classes in the order of the table above, for a choice by hand. */
export const ITEM_CLASS_OPTIONS = Object.entries(TRADE_CATEGORIES).map(([label, value]) => ({ label, value }))

export function itemClassOf(category: string): string | undefined {
  return ITEM_CLASS_OPTIONS.find(option => option.value === category)?.label
}

export function tradeCategoryOf(itemClass: string): string | undefined {
  return Object.hasOwn(TRADE_CATEGORIES, itemClass) ? TRADE_CATEGORIES[itemClass] : undefined
}

/** Folder of an item's picture -> item class, see `itemArt.json`; the only committed list that tells them for base types. */
const ART_FOLDERS: Record<string, string> = {
  'Weapons/OneHandWeapons/Claws': 'Claws',
  'Weapons/OneHandWeapons/Daggers': 'Daggers',
  'Weapons/OneHandWeapons/OneHandSwords': 'One Hand Swords',
  'Weapons/OneHandWeapons/OneHandAxes': 'One Hand Axes',
  'Weapons/OneHandWeapons/OneHandMaces': 'One Hand Maces',
  'Weapons/OneHandWeapons/OneHandSpears': 'Spears',
  'Weapons/OneHandWeapons/Flails': 'Flails',
  'Weapons/OneHandWeapons/Scepters': 'Sceptres',
  'Weapons/OneHandWeapons/Wands': 'Wands',
  'Weapons/TwoHandWeapons/TwoHandSwords': 'Two Hand Swords',
  'Weapons/TwoHandWeapons/TwoHandAxes': 'Two Hand Axes',
  'Weapons/TwoHandWeapons/TwoHandMaces': 'Two Hand Maces',
  'Weapons/TwoHandWeapons/WarStaves': 'Quarterstaves',
  'Weapons/TwoHandWeapons/Bows': 'Bows',
  'Weapons/TwoHandWeapons/Crossbows': 'Crossbows',
  'Weapons/TwoHandWeapons/Staves': 'Staves',
  'Weapons/TwoHandWeapons/FishingRods': 'Fishing Rods',
  'Weapons/TwoHandWeapons/Traps': 'Traps',
  'Offhand/Talismans': 'Talismans',
  'Offhand/Foci': 'Foci',
  'Offhand/Shields/Buckler': 'Bucklers',
  'Offhand/Shields/Crest': 'Crest Shields',
  'Offhand/Shields/Shield': 'Targes',
  'Offhand/Shields/Tower': 'Tower Shields',
  'Armours/Helmets': 'Helmets',
  'Armours/BodyArmours': 'Body Armours',
  'Armours/Gloves': 'Gloves',
  'Armours/Boots': 'Boots',
  'Quivers': 'Quivers',
  'Amulets': 'Amulets',
  'Belts': 'Belts',
  'Rings': 'Rings',
  'Jewels': 'Jewels',
  'Flasks/Basetypes/FlaskLife': 'Life Flasks',
  'Flasks/Basetypes/FlaskMana': 'Mana Flasks',
  'Charms': 'Charms',
  'Maps': 'Waystones',
  'Currency/PrecursorTablets': 'Tablet',
  'Relics': 'Relics'
}

/** Item class of a base type from the path of its picture. */
export function itemClassOfArt(path: string): string | undefined {
  const folder = Object.keys(ART_FOLDERS).find(start => path.startsWith(start) && /^(?:\d|\/)/.test(path.slice(start.length)))
  return folder && ART_FOLDERS[folder]
}

/** Weapons and armour have local mods: they change the item's own values instead of the character. */
export function itemSlotKind(itemClass: string): ItemSlotKind {
  const category = tradeCategoryOf(itemClass)
  if (category?.startsWith('weapon.')) return 'weapon'
  if (category?.startsWith('armour.') && category !== 'armour.quiver') return 'armour'
  return 'other'
}

/** Where an item is worn; classes without a kind are not gear. */
export type GearKind = 'oneHand' | 'twoHand' | 'offHand' | 'helmet' | 'body' | 'gloves' | 'boots' | 'belt' | 'amulet' | 'ring' | 'jewel' | 'lifeFlask' | 'manaFlask' | 'charm'

/** GGG Trade category -> where it is worn. Hands of the weapons from the tags of the RePoE base items. */
const GEAR_KINDS: Record<string, GearKind> = {
  'weapon.claw': 'oneHand',
  'weapon.dagger': 'oneHand',
  'weapon.onesword': 'oneHand',
  'weapon.oneaxe': 'oneHand',
  'weapon.onemace': 'oneHand',
  'weapon.spear': 'oneHand',
  'weapon.flail': 'oneHand',
  'weapon.wand': 'oneHand',
  'weapon.sceptre': 'oneHand',
  'weapon.twosword': 'twoHand',
  'weapon.twoaxe': 'twoHand',
  'weapon.twomace': 'twoHand',
  'weapon.warstaff': 'twoHand',
  'weapon.talisman': 'twoHand',
  'weapon.bow': 'twoHand',
  'weapon.crossbow': 'twoHand',
  'weapon.staff': 'twoHand',
  'weapon.rod': 'twoHand',
  'weapon.trap': 'twoHand',
  'armour.helmet': 'helmet',
  'armour.chest': 'body',
  'armour.gloves': 'gloves',
  'armour.boots': 'boots',
  'armour.quiver': 'offHand',
  'armour.shield': 'offHand',
  'armour.towershield': 'offHand',
  'armour.targe': 'offHand',
  'armour.crestshield': 'offHand',
  'armour.focus': 'offHand',
  'armour.buckler': 'offHand',
  'accessory.amulet': 'amulet',
  'accessory.belt': 'belt',
  'accessory.ring': 'ring',
  'jewel': 'jewel',
  'flask.life': 'lifeFlask',
  'flask.mana': 'manaFlask',
  'flask.charm': 'charm'
}

export function gearKindOf(itemClass: string): GearKind | undefined {
  return GEAR_KINDS[tradeCategoryOf(itemClass) ?? '']
}

/** Whether the weapon of the main hand needs the hand the other item is in. A quiver goes with a two-handed bow. */
export function needsBothHands(main: string, off: string): boolean {
  return gearKindOf(main) === 'twoHand' && off !== 'Quivers'
}
