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
