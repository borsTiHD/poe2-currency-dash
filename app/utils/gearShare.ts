import type { GearCharacter } from './gearCharacter'
import { GEAR_SLOT_IDS } from './gearSlots'
import { allEntries, isEditedItem, MAX_GEAR_FILE_BYTES, parseJson, placedEntries, readGivenSets, wishedEntries, type GearEntry, type GearSet, type GivenGearEntry, type GivenGearSet } from './gearStore'
import { SET_HASH } from './hashData'
import { parseItemText, withoutItemPrice } from './itemText'
import { canPackText, packText, unpackText } from './textPacking'

/** Start of the part behind `#`, which the browser never sends to the server. Then the version, a dot and the packed set. */
/** Goes up when older pages would read a link wrongly. */
export const SHARED_SET_VERSION = 1
/** Browsers stop at 1 to 2 million characters for a whole address. */
export const MAX_SHARED_SET_LENGTH = 1_000_000
/** What a normal message can hold there. */
export const DISCORD_MESSAGE_LENGTH = 2000

/** What the visitor can add to a shared set. */
export interface ShareOptions {
  notes: boolean
  /** Costs, and the price in the text of an item. */
  costs: boolean
  bench: boolean
}
/** Nobody gives away more than the gear without saying so. */
export const DEFAULT_SHARE_OPTIONS: ShareOptions = { notes: false, costs: false, bench: false }

function sharedEntry({ source, note, cost }: GearEntry, { notes, costs }: ShareOptions): GivenGearEntry {
  return {
    source: source.kind === 'item'
      // The item it was before stays here, but nobody should take a changed one for real.
      ? { kind: 'item', text: costs ? source.text.replace(/\r/g, '') : withoutItemPrice(source.text), ...(isEditedItem(source) ? { edited: true } : {}) }
      : source,
    ...(notes && note ? { note } : {}),
    ...(costs && cost ? { cost } : {})
  }
}

/** What others get of a set: nothing that only matters in this browser, and only what the visitor chose. */
export function sharedGearSet(set: GearSet, options: ShareOptions): GivenGearSet {
  const entry = (given: GearEntry) => sharedEntry(given, options)
  const slots = GEAR_SLOT_IDS.flatMap(slot => set.slots[slot] ? [[slot, entry(set.slots[slot])]] : [])
  const wishes = GEAR_SLOT_IDS.flatMap(slot => set.wishes[slot]?.length ? [[slot, set.wishes[slot].map(entry)]] : [])
  return {
    ...(set.name ? { name: set.name } : {}),
    weaponSet: set.weaponSet,
    ...(slots.length ? { slots: Object.fromEntries(slots) } : {}),
    ...(wishes.length ? { wishes: Object.fromEntries(wishes) } : {}),
    ...(set.jewels.length ? { jewels: set.jewels.map(entry) } : {}),
    ...(options.bench && set.bench.length ? { bench: set.bench.map(entry) } : {}),
    ...(set.character ? { character: set.character } : {})
  }
}

export interface ShareSummary {
  name: string
  /** Items in the slots, of all weapon sets. */
  worn: number
  jewels: number
  /** Of the slots and among the jewels. */
  wishes: number
  character?: GearCharacter
  /** What the options would add, whether they are on or not. Notes and costs only count entries that are shared. */
  notes: number
  costs: number
  bench: number
}

/** What a shared set contains, to look at before it is given away. */
export function summarizeShare(set: GearSet, { bench }: Pick<ShareOptions, 'bench'>): ShareSummary {
  const entries = bench ? allEntries(set) : placedEntries(set).map(({ entry }) => entry)
  const hasPrice = ({ source }: GearEntry) => {
    const result = source.kind === 'item' ? parseItemText(source.text) : undefined
    return Boolean(result?.ok && result.item.price)
  }
  const wishedJewels = set.jewels.filter(({ source }) => source.kind === 'wish').length
  return {
    name: set.name,
    worn: Object.values(set.slots).length,
    jewels: set.jewels.length - wishedJewels,
    wishes: wishedEntries(set).length + wishedJewels,
    character: set.character,
    notes: entries.filter(({ note }) => note).length,
    costs: entries.filter(entry => entry.cost || hasPrice(entry)).length,
    bench: set.bench.length
  }
}

/** `unsupported` = this browser cannot pack or unpack text. */
export type SharedSetProblem = 'unsupported' | 'tooLong' | 'newer' | 'broken'
type Result<T> = { ok: true } & T | { ok: false, problem: SharedSetProblem }

export const isSharedSetHash = (hash: string): boolean => hash.startsWith(SET_HASH)

/** The set as the part of a link behind `#`. */
export async function sharedSetHash(set: GivenGearSet): Promise<Result<{ hash: string }>> {
  const packed = await packText(JSON.stringify(set))
  if (packed === null) return { ok: false, problem: 'unsupported' }
  const hash = `${SET_HASH}${SHARED_SET_VERSION}.${packed}`
  return hash.length > MAX_SHARED_SET_LENGTH ? { ok: false, problem: 'tooLong' } : { ok: true, hash }
}

/** Reads the set of a link. Links can come from anybody, so size and every field are checked. */
export async function readSharedSet(hash: string): Promise<Result<{ set: GearSet, skipped: number }>> {
  if (hash.length > MAX_SHARED_SET_LENGTH) return { ok: false, problem: 'tooLong' }
  const [, version, packed] = hash.slice(SET_HASH.length).match(/^(\d{1,6})\.(.+)$/s) ?? []
  if (!isSharedSetHash(hash) || !version || !packed || Number(version) < 1) return { ok: false, problem: 'broken' }
  if (Number(version) > SHARED_SET_VERSION) return { ok: false, problem: 'newer' }
  if (!canPackText()) return { ok: false, problem: 'unsupported' }
  const given = parseJson(await unpackText(packed, MAX_GEAR_FILE_BYTES))
  const { sets: [set], skipped } = readGivenSets(given ? [given] : [])
  return set && allEntries(set).length ? { ok: true, set, skipped } : { ok: false, problem: 'broken' }
}
