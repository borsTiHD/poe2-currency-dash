import { gearKindOf, type GearKind } from './itemClasses'

/** The character has three pairs of weapons, of which one is active. */
export const WEAPON_SETS = [1, 2, 3] as const
export type WeaponSet = typeof WEAPON_SETS[number]
export const WEAPON_SET_NAMES: Record<WeaponSet, string> = { 1: 'I', 2: 'II', 3: 'III' }

export const WORN_SLOTS = ['helmet', 'body', 'gloves', 'boots', 'belt', 'amulet', 'ring1', 'ring2', 'lifeFlask', 'manaFlask', 'charm1', 'charm2', 'charm3'] as const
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
export type GearPlace = GearSlotId | typeof JEWELS

const WORN_SLOTS_OF: Record<Exclude<GearKind, 'oneHand' | 'twoHand' | 'offHand' | 'jewel'>, WornSlotId[]> = {
  helmet: ['helmet'],
  body: ['body'],
  gloves: ['gloves'],
  boots: ['boots'],
  belt: ['belt'],
  amulet: ['amulet'],
  ring: ['ring1', 'ring2'],
  lifeFlask: ['lifeFlask'],
  manaFlask: ['manaFlask'],
  charm: ['charm1', 'charm2', 'charm3']
}
const HANDS_OF: Partial<Record<GearKind, WeaponHand[]>> = { oneHand: ['main', 'off'], twoHand: ['main'], offHand: ['off'] }

/** Slots an item class fits into, the active weapon set first. Empty for jewels and for everything that is not gear. */
export function gearSlotsFor(itemClass: string, weaponSet: WeaponSet = 1): GearSlotId[] {
  const kind = gearKindOf(itemClass)
  if (!kind || kind === 'jewel') return []
  const hands = HANDS_OF[kind]
  if (!hands) return WORN_SLOTS_OF[kind as keyof typeof WORN_SLOTS_OF]
  return [weaponSet, ...WEAPON_SETS.filter(set => set !== weaponSet)].flatMap(set => hands.map(hand => weaponSlot(hand, set)))
}

export function fitsPlace(itemClass: string, place: GearPlace): boolean {
  return place === JEWELS ? gearKindOf(itemClass) === 'jewel' : gearSlotsFor(itemClass).includes(place)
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
  /** Slot that was clicked before; it comes first when the item fits there. */
  picked?: GearSlotId | null
}

/** Where a pasted item goes. Nothing is replaced without asking, and a second weapon could go to several places. */
export function findGearTarget(itemClass: string, { weaponSet, isTaken, picked }: GearTargetOptions): GearTarget {
  if (gearKindOf(itemClass) === 'jewel') return { kind: 'free', place: JEWELS }
  const options = gearSlotsFor(itemClass, weaponSet)
  const [first] = options
  if (!first) return { kind: 'notGear' }
  const isWeapon = Boolean(weaponSlotOf(first))
  const slot = picked && options.includes(picked) ? picked : isWeapon ? first : options.find(option => !isTaken(option)) ?? first
  return isTaken(slot) ? { kind: 'taken', slot, options } : { kind: 'free', place: slot }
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
export const GEAR_LAYOUT: Record<WornSlotId | WeaponHand, GearSlotArea> = {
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
  charm1: area(6, 14, 2, 2),
  charm2: area(8, 14, 2, 2),
  charm3: area(10, 14, 2, 2),
  manaFlask: area(12, 13, 2, 4)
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
