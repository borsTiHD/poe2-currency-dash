import { gearKindOf, type GearKind } from './itemClasses'

/** The character has three pairs of weapons, of which one is active. */
export const WEAPON_SETS = [1, 2, 3] as const
export type WeaponSet = typeof WEAPON_SETS[number]
export const WEAPON_SET_NAMES: Record<WeaponSet, string> = { 1: 'I', 2: 'II', 3: 'III' }

/** The most a character can have; how many it really has depends on the belt and on other items. */
export const CHARM_SLOTS = ['charm1', 'charm2', 'charm3', 'charm4', 'charm5', 'charm6'] as const
export type CharmSlotId = typeof CHARM_SLOTS[number]
/** These are always shown. */
const USUAL_CHARMS = 3

/** Slots every character has. */
export const FIXED_SLOTS = ['helmet', 'body', 'gloves', 'boots', 'belt', 'amulet', 'ring1', 'ring2', 'lifeFlask', 'manaFlask'] as const
export const WORN_SLOTS = [...FIXED_SLOTS, ...CHARM_SLOTS] as const
export type WornSlotId = typeof WORN_SLOTS[number]
export type WeaponHand = 'main' | 'off'
export type WeaponSlotId = `${WeaponHand}${WeaponSet}`
export type GearSlotId = WornSlotId | WeaponSlotId

export const weaponSlot = (hand: WeaponHand, set: WeaponSet): WeaponSlotId => `${hand}${set}`
export const GEAR_SLOT_IDS: readonly GearSlotId[] = [...WEAPON_SETS.flatMap(set => [weaponSlot('main', set), weaponSlot('off', set)]), ...WORN_SLOTS]

export function isWeaponSet(value: unknown): value is WeaponSet {
  return (WEAPON_SETS as readonly unknown[]).includes(value)
}

/** Hand and weapon set of a weapon slot; undefined for everything that is worn with every set. */
export function weaponSlotOf(slot: GearSlotId): { hand: WeaponHand, set: WeaponSet } | undefined {
  const match = slot.match(/^(main|off)([123])$/)
  return match ? { hand: match[1] as WeaponHand, set: Number(match[2]) as WeaponSet } : undefined
}

/** Jewels lie in the passive tree: a list without places. */
export const JEWELS = 'jewels'

/** Wishes per slot. They are stored as lists, so a higher number only needs a page that shows them. */
export const MAX_GEAR_WISHES: number = 1
export type GearPlace = GearSlotId | typeof JEWELS
export const GEAR_PLACES: readonly GearPlace[] = [...GEAR_SLOT_IDS, JEWELS]

/** Items of a set that are not worn at the moment; no place to put something on. */
export const BENCH = 'bench'

const WORN_SLOTS_OF: Record<Exclude<GearKind, 'oneHand' | 'twoHand' | 'offHand' | 'jewel'>, readonly WornSlotId[]> = {
  helmet: ['helmet'],
  body: ['body'],
  gloves: ['gloves'],
  boots: ['boots'],
  belt: ['belt'],
  amulet: ['amulet'],
  ring: ['ring1', 'ring2'],
  lifeFlask: ['lifeFlask'],
  manaFlask: ['manaFlask'],
  charm: CHARM_SLOTS
}
const HANDS_OF: Partial<Record<GearKind, WeaponHand[]>> = { oneHand: ['main', 'off'], twoHand: ['main'], offHand: ['off'] }

/** Slots an item class fits into, the active weapon set first. Empty for jewels and for everything that is not gear. */
export function gearSlotsFor(itemClass: string, weaponSet: WeaponSet = 1): readonly GearSlotId[] {
  const kind = gearKindOf(itemClass)
  if (!kind || kind === 'jewel') return []
  const hands = HANDS_OF[kind]
  if (!hands) return WORN_SLOTS_OF[kind as keyof typeof WORN_SLOTS_OF]
  return [weaponSet, ...WEAPON_SETS.filter(set => set !== weaponSet)].flatMap(set => hands.map(hand => weaponSlot(hand, set)))
}

export function fitsPlace(itemClass: string, place: GearPlace): boolean {
  return place === JEWELS ? gearKindOf(itemClass) === 'jewel' : gearSlotsFor(itemClass).includes(place)
}

/** The usual charm slots, and one more as soon as all shown ones are taken. */
export function shownCharmSlots(isTaken: (slot: GearSlotId) => boolean): CharmSlotId[] {
  const count = Math.max(USUAL_CHARMS, CHARM_SLOTS.findLastIndex(isTaken) + 1)
  const shown = CHARM_SLOTS.slice(0, count)
  return shown.every(isTaken) ? CHARM_SLOTS.slice(0, count + 1) : shown
}

/** Whether a slot is there at the moment: charms only get more slots when they need them. */
export function isShownSlot(slot: GearSlotId, isTaken: (slot: GearSlotId) => boolean): boolean {
  const isCharm = (CHARM_SLOTS as readonly GearSlotId[]).includes(slot)
  return !isCharm || (shownCharmSlots(isTaken) as GearSlotId[]).includes(slot)
}

/** Every place of the active weapon set, for something that could go anywhere. */
export function shownPlaces(weaponSet: WeaponSet, isTaken: (slot: GearSlotId) => boolean): GearPlace[] {
  return [weaponSlot('main', weaponSet), weaponSlot('off', weaponSet), ...FIXED_SLOTS, ...shownCharmSlots(isTaken), JEWELS]
}

export type GearTarget
  /** Free, the item can go there at once. */
  = { kind: 'free', place: GearPlace }
  /** Taken: compare with this slot; `options` are all slots the item fits into, also free ones. */
    | { kind: 'taken', slot: GearSlotId, options: GearSlotId[] }
    | { kind: 'notGear' }

interface GearTargetOptions {
  weaponSet: WeaponSet
  isTaken: (slot: GearSlotId) => boolean
  /** Whether anything is there, also a wish next to a free place; decides which charm slots are shown. */
  isUsed?: (slot: GearSlotId) => boolean
  /** What is worn there, if that is known. */
  kindIn: (slot: GearSlotId) => GearKind | undefined
  /** Slot that was clicked before; it comes first when the item fits there. */
  picked?: GearSlotId | null
}

/** Every shown slot an item class fits into, the active weapon set first. */
export function shownSlotsFor(itemClass: string, { weaponSet, isTaken, isUsed = isTaken }: Pick<GearTargetOptions, 'weaponSet' | 'isTaken' | 'isUsed'>): GearSlotId[] {
  return gearSlotsFor(itemClass, weaponSet).filter(option => isShownSlot(option, isUsed))
}

/** The other hand is needed for a two-handed weapon. */
function isBlocked(slot: GearSlotId, itemClass: string, kindIn: GearTargetOptions['kindIn']): boolean {
  const weapon = weaponSlotOf(slot)
  return gearKindOf(itemClass) === 'oneHand' && weapon?.hand === 'off' && kindIn(weaponSlot('main', weapon.set)) === 'twoHand'
}

/**
 * Where a pasted item goes. Nothing is replaced without asking. A second one-handed weapon joins the first one;
 * every other second weapon could go to several places.
 */
export function findGearTarget(itemClass: string, { weaponSet, isTaken, isUsed, kindIn, picked }: GearTargetOptions): GearTarget {
  const kind = gearKindOf(itemClass)
  if (kind === 'jewel') return { kind: 'free', place: JEWELS }
  const options = shownSlotsFor(itemClass, { weaponSet, isTaken, isUsed })
  const [first, second] = options
  if (!first) return { kind: 'notGear' }
  const proposed = () => {
    if (!weaponSlotOf(first)) return options.find(option => !isTaken(option)) ?? first
    return kind === 'oneHand' && second && kindIn(first) === 'oneHand' && !isTaken(second) ? second : first
  }
  const slot = picked && options.includes(picked) ? picked : proposed()
  return isTaken(slot) ? { kind: 'taken', slot, options } : { kind: 'free', place: slot }
}

/** Free place for one more of an item that is worn already, e.g. the same ring twice. */
export function findFreePlace(itemClass: string, options: Omit<GearTargetOptions, 'picked'>): GearPlace | undefined {
  const target = findGearTarget(itemClass, options)
  if (target.kind !== 'taken') return target.kind === 'free' ? target.place : undefined
  return target.options.find(slot => !options.isTaken(slot) && !isBlocked(slot, itemClass, options.kindIn))
}

/**
 * Slots a wish could mean when nobody said which one: two rings are worn, and it is for one of them. Empty when there
 * is only one, or when nothing is worn in any of them, because then one is as good as the other.
 */
export function findWishedSlots(itemClass: string, options: Omit<GearTargetOptions, 'picked'> & { isWorn: (slot: GearSlotId) => boolean }): GearSlotId[] {
  const free = shownSlotsFor(itemClass, options).filter((slot) => {
    const weapon = weaponSlotOf(slot)
    return !options.isTaken(slot) && (!weapon || weapon.set === options.weaponSet) && !isBlocked(slot, itemClass, options.kindIn)
  })
  return free.length > 1 && free.some(options.isWorn) ? free : []
}

/** Place of a slot in the inventory, in half cells of the game. */
export interface GearSlotArea {
  column: number
  row: number
  width: number
  height: number
}

const area = (column: number, row: number, width: number, height: number): GearSlotArea => ({ column, row, width, height })

/** Width of the inventory without the weapons of the other sets. */
export const GEAR_COLUMNS = 16
/** What the weapons of the other sets need on each side. */
export const GEAR_EDGE_COLUMNS = 2
export const GEAR_ROWS = 16

/** Measured in the inventory of the game; the weapon slots stand for the active set. */
export const GEAR_LAYOUT: Record<typeof FIXED_SLOTS[number] | WeaponHand, GearSlotArea> = {
  main: area(1, 1, 4, 8),
  off: area(13, 1, 4, 8),
  helmet: area(7, 1, 4, 4),
  body: area(7, 5, 4, 6),
  belt: area(7, 11, 4, 2),
  amulet: area(11, 5, 2, 2),
  ring1: area(5, 7, 2, 2),
  ring2: area(11, 7, 2, 2),
  gloves: area(3, 9, 4, 4),
  boots: area(11, 9, 4, 4),
  lifeFlask: area(4, 13, 2, 4),
  manaFlask: area(12, 13, 2, 4)
}

/** Charms between the flasks: three in one row, more of them in two. */
export function charmLayout(isTaken: (slot: GearSlotId) => boolean): Array<{ slot: CharmSlotId, area: GearSlotArea }> {
  const shown = shownCharmSlots(isTaken)
  const top = shown.length > USUAL_CHARMS ? 13 : 14
  return shown.map((slot, i) => ({ slot, area: area(6 + i % USUAL_CHARMS * 2, top + Math.floor(i / USUAL_CHARMS) * 2, 2, 2) }))
}

/** Weapons of the other two sets, small at the edge like in the game. */
export function otherWeaponSlots(active: WeaponSet): Array<{ slot: WeaponSlotId, set: WeaponSet, area: GearSlotArea }> {
  const others = WEAPON_SETS.filter(set => set !== active)
  return (['main', 'off'] as const).flatMap(hand => others.map((set, i) => ({
    slot: weaponSlot(hand, set),
    set,
    area: area(hand === 'main' ? 1 - GEAR_EDGE_COLUMNS : GEAR_COLUMNS + 1, 1 + i * 4, GEAR_EDGE_COLUMNS, 4)
  })))
}
