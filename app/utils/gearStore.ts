import { isRecord } from '~~/shared/utils/values'
import { cleanCharacter, revertCharacter, type GearCharacter } from './gearCharacter'
import { BENCH, GEAR_PLACES, GEAR_SLOT_IDS, JEWELS, MAX_GEAR_WISHES, fitsPlace, isWeaponSet, weaponSlot, weaponSlotOf, type GearPlace, type GearSlotId, type WeaponSet } from './gearSlots'
import { MAX_GEAR_SEARCH_LENGTH, readGearWish } from './gearWish'
import { createId } from './id'
import { gearKindOf, itemClassOf, needsBothHands } from './itemClasses'
import { isEditorHash } from './itemEditorLink'
import { AFFIX_KINDS, MAX_ITEM_TEXT_LENGTH, parseItemText, type ItemTextPrice } from './itemText'
import { restoreOriginal } from './itemTextEdit'
import { normalizeAmount } from './portfolio'

export const MAX_GEAR_SETS = 20
export const MAX_GEAR_JEWELS = 40
export const MAX_GEAR_BENCH = 60
export const MAX_GEAR_NAME_LENGTH = 60
export const MAX_GEAR_NOTE_LENGTH = 1000
export const MAX_GEAR_FILE_BYTES = 4 * 1024 * 1024
const MAX_ID_LENGTH = 80
const CURRENCY_PATTERN = /^[a-z][a-z'-]{0,39}$/
const EXPORT_FORMAT = 'poe2-currency-dash.armoury'

/** Price with the id of a currency; unknown short names of an item text stay as they are. */
export type GearCost = ItemTextPrice

export type GearSource
  /**
   * Text of the game, so better reading also helps items that are stored already. `original` = the real item, only after
   * a change made here. `edited` = somebody else changed it before it was given away, and nobody here knows how.
   */
  = { kind: 'item', text: string, original?: string, edited?: true }
  /** Search for an item that is still missing, in the form of `editorToHash`, see `readGearWish`. */
    | { kind: 'wish', search: string }

export type ItemSource = Extract<GearSource, { kind: 'item' }>

/** Whether the text is no longer the one of the game. */
export const isEditedItem = (source: GearSource): boolean => source.kind === 'item' && Boolean(source.edited ?? source.original)

/** The item with a changed text. The first change keeps the real one, and whoever gets back to it has the real one again. */
export function withItemText({ text, original = text, edited }: ItemSource, next: string): ItemSource {
  const restored = restoreOriginal(next, original)
  const kept = restored.length > MAX_ITEM_TEXT_LENGTH ? next : restored
  return { kind: 'item', text: kept, ...(kept === original ? {} : { original }), ...(edited ? { edited } : {}) }
}

/** The item as it was before it was changed here. */
export const withOriginalText = (source: ItemSource): ItemSource => withItemText(source, source.original ?? source.text)

export interface GearEntry {
  id: string
  source: GearSource
  note?: string
  cost?: GearCost
  addedAt: number
}

export type GearSlots = Partial<Record<GearSlotId, GearEntry>>
export type GearWishes = Partial<Record<GearPlace, GearEntry[]>>
/** What an entry is for its slot; both have their own place there. */
export type GearRole = 'worn' | 'wish'

export interface GearSet {
  id: string
  /** Empty until it is named. */
  name: string
  /** The active one. */
  weaponSet: WeaponSet
  /** Items that are worn, never wishes. */
  slots: GearSlots
  /** What is wanted for a place one day, next to what is worn there: searches, or items somebody else has. Those for jewels replace no certain one. */
  wishes: GearWishes
  /** Worn ones, without places of their own. */
  jewels: GearEntry[]
  /** Items the character has and does not wear at the moment, the latest first. Never searches. */
  bench: GearEntry[]
  /** Progress and bonuses of the character; missing while nothing differs from the defaults. */
  character?: GearCharacter
}

/** Always has at least one set. */
export interface ArmouryStore {
  version: 1
  activeSet: string
  sets: GearSet[]
}

/** Id of the set everybody starts with: the same on the server and in the browser. */
const FIRST_SET_ID = 'first'

export function createGearSet(name = '', id = createId()): GearSet {
  return { id, name: cleanName(name), weaponSet: 1, slots: {}, wishes: {}, jewels: [], bench: [] }
}

export function emptyArmoury(): ArmouryStore {
  return { version: 1, activeSet: FIRST_SET_ID, sets: [createGearSet('', FIRST_SET_ID)] }
}

export function createGearEntry(text: string, extras: Pick<GearEntry, 'cost'> = {}): GearEntry {
  return { id: createId(), source: { kind: 'item', text: text.slice(0, MAX_ITEM_TEXT_LENGTH).trim() }, ...extras, addedAt: Date.now() }
}

export function createGearWish(search: string, extras: Pick<GearEntry, 'cost'> = {}): GearEntry {
  return { id: createId(), source: { kind: 'wish', search }, ...extras, addedAt: Date.now() }
}

/** Item class of an entry: empty for a wish that could be anything, undefined when it cannot be read. */
export function gearClassOf(source: GearSource): string | undefined {
  if (source.kind === 'wish') {
    const wish = readGearWish(source.search)
    return wish ? itemClassOf(wish.category) ?? '' : undefined
  }
  const result = parseItemText(source.text)
  return result.ok ? result.item.itemClass : undefined
}

/** Whether something of this class can lie there. */
export function fitsGearPlace(source: GearSource, place: GearPlace): boolean {
  const itemClass = gearClassOf(source)
  if (itemClass === undefined) return false
  return itemClass === '' ? source.kind === 'wish' : fitsPlace(itemClass, place)
}

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_GEAR_NAME_LENGTH).trim() : ''
}

export function cleanNote(value: unknown): string | undefined {
  return (typeof value === 'string' ? value.trim().slice(0, MAX_GEAR_NOTE_LENGTH) : '') || undefined
}

export function cleanCost(value: unknown): GearCost | undefined {
  if (!isRecord(value)) return undefined
  const amount = normalizeAmount(value.amount)
  return amount && typeof value.currency === 'string' && CURRENCY_PATTERN.test(value.currency) ? { amount, currency: value.currency } : undefined
}

const textWithin = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= max

/** Going back to an item of another kind would put it where it does not belong. */
function isOriginalFor(text: string, original: unknown): original is string {
  if (!textWithin(original, MAX_ITEM_TEXT_LENGTH)) return false
  const [now, before] = [parseItemText(text), parseItemText(original)]
  return now.ok && before.ok && now.item.itemClass === before.item.itemClass
}

function parseSource(value: unknown): GearSource | null {
  if (!isRecord(value)) return null
  if (value.kind === 'wish') return textWithin(value.search, MAX_GEAR_SEARCH_LENGTH) && isEditorHash(value.search) ? { kind: 'wish', search: value.search } : null
  if (value.kind !== 'item' || !textWithin(value.text, MAX_ITEM_TEXT_LENGTH)) return null
  const { text, original } = value
  const hasOriginal = original !== undefined && original !== text
  const isUsable = hasOriginal && isOriginalFor(text, original)
  return { kind: 'item', text, ...(isUsable ? { original } : {}), ...(value.edited === true || (hasOriginal && !isUsable) ? { edited: true } : {}) }
}

/** Ids tell entries apart, so a missing or repeated one is replaced. */
function takeId(value: unknown, used: Set<string>): string {
  const id = typeof value === 'string' && value && value.length <= MAX_ID_LENGTH && !used.has(value) ? value : createId()
  used.add(id)
  return id
}

function parseEntry(value: unknown, used: Set<string>): GearEntry | null {
  if (!isRecord(value)) return null
  const source = parseSource(value.source)
  if (!source) return null
  const note = cleanNote(value.note)
  const cost = cleanCost(value.cost)
  const addedAt = typeof value.addedAt === 'number' && Number.isFinite(value.addedAt) && value.addedAt > 0 ? value.addedAt : 0
  return { id: takeId(value.id, used), source, ...(note ? { note } : {}), ...(cost ? { cost } : {}), addedAt }
}

function parseEntries(value: unknown, max: number, used: Set<string>): GearEntry[] {
  return (Array.isArray(value) ? value : []).slice(0, max).flatMap(entry => parseEntry(entry, used) ?? [])
}

/** Slots without entries are left out, so equal sets look the same. */
function wishesOf(entriesOf: (place: GearPlace) => GearEntry[]): GearWishes {
  return Object.fromEntries(GEAR_PLACES.flatMap((place) => {
    const entries = entriesOf(place)
    return entries.length ? [[place, entries]] : []
  }))
}
const mapWishes = (wishes: GearWishes, edit: (entries: GearEntry[], place: GearPlace) => GearEntry[]): GearWishes => wishesOf(place => edit(wishes[place] ?? [], place))
const maxWishes = (place: GearPlace) => place === JEWELS ? MAX_GEAR_JEWELS : MAX_GEAR_WISHES

/** Every field is checked and unusable ones are left out, because files and links come from anybody. */
function parseGearSet(value: unknown, usedSets: Set<string>): GearSet | null {
  if (!isRecord(value)) return null
  const used = new Set<string>()
  const read = (given: unknown, slot: GearPlace): unknown => isRecord(given) && Object.hasOwn(given, slot) ? given[slot] : undefined
  const slots: GearSlots = {}
  // At first a wish took the place of the item, and those for jewels were among them.
  const moved: GearWishes = {}
  for (const slot of GEAR_SLOT_IDS) {
    const entry = parseEntry(read(value.slots, slot), used)
    if (entry?.source.kind === 'wish') moved[slot] = [entry]
    else if (entry) slots[slot] = entry
  }
  const jewels = parseEntries(value.jewels, MAX_GEAR_JEWELS, used)
  moved[JEWELS] = jewels.filter(({ source }) => source.kind === 'wish')
  const wishes = wishesOf(place => [
    ...parseEntries([read(value.wishes, place)].flat(), maxWishes(place), used),
    ...moved[place] ?? []
  ].slice(0, maxWishes(place)))
  const character = cleanCharacter(value.character)
  return {
    id: takeId(value.id, usedSets),
    name: cleanName(value.name),
    weaponSet: isWeaponSet(value.weaponSet) ? value.weaponSet : 1,
    slots,
    wishes,
    jewels: jewels.filter(({ source }) => source.kind === 'item'),
    bench: parseEntries(value.bench, MAX_GEAR_BENCH, used).filter(({ source }) => source.kind === 'item'),
    ...(character ? { character } : {})
  }
}

function parseGearSets(value: unknown): GearSet[] {
  const used = new Set<string>()
  return (Array.isArray(value) ? value : []).slice(0, MAX_GEAR_SETS).flatMap(set => parseGearSet(set, used) ?? [])
}

export function parseJson(text: string | null): Record<string, unknown> | null {
  try {
    const parsed: unknown = text ? JSON.parse(text) : null
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function parseArmoury(raw: string | null): ArmouryStore {
  const stored = parseJson(raw)
  const sets = parseGearSets(stored?.sets)
  const [first] = sets
  if (!first) return emptyArmoury()
  return { version: 1, activeSet: sets.find(set => set.id === stored?.activeSet)?.id ?? first.id, sets }
}

export function serializeArmoury(store: ArmouryStore): string {
  return JSON.stringify(store)
}

// Reading a set

export function activeGearSet(store: ArmouryStore): GearSet {
  return store.sets.find(set => set.id === store.activeSet) ?? store.sets[0]!
}

export interface PlacedEntry { place: GearPlace, entry: GearEntry }

/** Everything that is worn: in the order of the slots, then the jewels. */
export function wornEntries(set: GearSet): PlacedEntry[] {
  const worn = GEAR_SLOT_IDS.flatMap(place => set.slots[place] ? [{ place, entry: set.slots[place] }] : [])
  return [...worn, ...set.jewels.map(entry => ({ place: JEWELS, entry } as const))]
}

/** What is wanted: for the slots in their order, then jewels. */
export function wishedEntries(set: GearSet): PlacedEntry[] {
  return GEAR_PLACES.flatMap(place => (set.wishes[place] ?? []).map(entry => ({ place, entry })))
}

/** Items and wishes of every place; not the bench. */
export function placedEntries(set: GearSet): PlacedEntry[] {
  return [...wornEntries(set), ...wishedEntries(set)]
}

/** Everything in a set. */
export function allEntries(set: GearSet): GearEntry[] {
  return [...placedEntries(set).map(({ entry }) => entry), ...set.bench]
}

/** A search is always a wish, an item only when the visitor says so. */
export const roleOf = (source: GearSource): GearRole => source.kind === 'wish' ? 'wish' : 'worn'

/** What would have to give way to a new entry; item and wish of a slot do not get in each other's way. */
export function rivalEntry(set: GearSet, slot: GearSlotId, role: GearRole): GearEntry | undefined {
  if (role === 'worn') return set.slots[slot]
  const wishes = set.wishes[slot] ?? []
  return wishes.length < MAX_GEAR_WISHES ? undefined : wishes[0]
}

/** Lines that change without the item changing: price, charges left and what the character who looks at it lacks. */
function itemIdentity(text: string): string {
  return text.split('\n')
    .map(line => line.replace(/ \((?:unmet|augmented)\)/g, '').trim())
    .filter(line => line && !/^(?:Note:|Currently has |-{4,}$)/i.test(line))
    .join('\n')
}

const sourceIdentity = (source: GearSource) => source.kind === 'item' ? itemIdentity(source.text) : source.search

/** The entry with this item or wish; an item that was edited here is also known by the text it had before. */
function findSource<T>(list: T[], sourceOf: (entry: T) => GearSource, source: GearSource): T | undefined {
  const identity = sourceIdentity(source)
  return list.find(entry => sourceOf(entry).kind === source.kind && sourceIdentity(sourceOf(entry)) === identity)
    ?? list.find(entry => source.kind === 'item' && isItemBefore(sourceOf(entry), source.text))
}

/** Whether this is the text an item had before it was edited here. */
export function isItemBefore(source: GearSource, text: string): boolean {
  if (source.kind !== 'item' || source.original === undefined) return false
  const identity = itemIdentity(text)
  return itemIdentity(source.original) === identity && itemIdentity(source.text) !== identity
}

/** What tells an item of its kind from others and no rune, quality, enchantment or corruption changes. */
function lastingIdentity(text: string): string | undefined {
  const result = parseItemText(text)
  if (!result.ok) return undefined
  const { itemClass, rarity, name, magicName, baseType, itemLevel, mods } = result.item
  if (rarity === 'rare') return name && JSON.stringify([itemClass, rarity, name, baseType, itemLevel])
  // Others share their names, so their modifiers have to be the same, too.
  const affixes = mods.filter(({ kind }) => AFFIX_KINDS.has(kind)).map(({ lines }) => lines.join('\n').replace(/\([^)]*\)/g, '')).sort()
  return (rarity === 'magic' || rarity === 'unique') && affixes.length
    ? JSON.stringify([itemClass, rarity, name ?? magicName, baseType, itemLevel, affixes])
    : undefined
}

/** Whether this is the same item before something about it changed in the game, e.g. a rune. */
export function isFormerVersion(former: GearSource, now: GearSource): boolean {
  if (former.kind !== 'item' || now.kind !== 'item' || sourceIdentity(former) === sourceIdentity(now) || isItemBefore(former, now.text)) return false
  const identity = lastingIdentity(now.text)
  return identity !== undefined && [former.original ?? former.text, former.text].some(text => lastingIdentity(text) === identity)
}

/** Where the set already has this item or wish. An item that is wanted can be put on as well, e.g. once it is bought. */
export function findSameEntry(set: GearSet, source: GearSource, role = roleOf(source)): PlacedEntry | undefined {
  return findSource(role === 'wish' ? wishedEntries(set) : wornEntries(set), ({ entry }) => entry.source, source)
}

/** The same item among those that are not worn. */
export function findBenched(set: GearSet, source: GearSource): GearEntry | undefined {
  return source.kind === 'item' ? findSource(set.bench, entry => entry.source, source) : undefined
}

/** Where an item is put on. */
export interface WearTarget {
  place: GearPlace
  /** Jewel that goes for it; without one it is one more. */
  jewel?: string
  /** A two-handed weapon and the other hand stay together, which some passives allow. */
  keepsHands?: boolean
}

/**
 * What has to go when an item is put on: the one in its place, and the other hand when one of both needs two. Hands
 * that hold such a pair already show that the character can do it.
 */
export function displacedEntries(set: GearSet, source: GearSource, { place, jewel, keepsHands }: WearTarget): GearEntry[] {
  if (place === JEWELS) return set.jewels.filter(({ id }) => id === jewel)
  const old = set.slots[place]
  const weapon = weaponSlotOf(place)
  const other = weapon && set.slots[weaponSlot(weapon.hand === 'main' ? 'off' : 'main', weapon.set)]
  const isBlocked = (entry?: Pick<GearEntry, 'source'>) => {
    if (!entry || !other) return false
    const [main, off] = (weapon!.hand === 'main' ? [entry, other] : [other, entry]).map(hand => gearClassOf(hand.source) ?? '')
    return needsBothHands(main!, off!)
  }
  return [...(old ? [old] : []), ...(other && !keepsHands && isBlocked({ source }) && !isBlocked(old) ? [other] : [])]
}

// Changing a set; every function returns a new one and leaves untouched parts as they are, see `revertChange`.

const mapSlots = (slots: GearSlots, edit: (entry: GearEntry) => GearEntry): GearSlots => Object.fromEntries(Object.entries(slots).map(([slot, entry]) => [slot, edit(entry)]))

/** Replaces what is there in this role: an item never touches the wish of the slot, and the other way round. Jewels are one more. */
export function putEntry(set: GearSet, place: GearPlace, entry: GearEntry, role = roleOf(entry.source)): GearSet {
  if (role === 'wish') {
    const wishes = [...set.wishes[place] ?? [], entry]
    return { ...set, wishes: { ...set.wishes, [place]: place === JEWELS ? wishes : wishes.slice(-MAX_GEAR_WISHES) } }
  }
  return place === JEWELS ? { ...set, jewels: [...set.jewels, entry] } : { ...set, slots: { ...set.slots, [place]: entry } }
}

/** Puts an item on, also one from the bench or a wish, with its note and cost. What has to go lies on the bench then. */
export function wearEntry(set: GearSet, entry: GearEntry, target: WearTarget): GearSet {
  const displaced = displacedEntries(set, entry.source, target)
  const gone = new Set(displaced.map(({ id }) => id))
  const rest = removeEntry(set, entry.id)
  const bench = [...displaced, ...rest.bench]
  if (target.place === JEWELS) {
    return { ...rest, bench, jewels: gone.size ? rest.jewels.map(jewel => gone.has(jewel.id) ? entry : jewel) : [...rest.jewels, entry] }
  }
  return { ...rest, bench, slots: { ...Object.fromEntries(Object.entries(rest.slots).filter(([, worn]) => !gone.has(worn.id))), [target.place]: entry } }
}

/**
 * Notes something as the wish of a place, also an item from the bench, with its note and cost. A wished item that has to
 * go lies on the bench then, a search is dropped.
 */
export function wishEntry(set: GearSet, place: GearPlace, entry: GearEntry): GearSet {
  const rest = removeEntry(set, entry.id)
  const old = place === JEWELS ? undefined : rivalEntry(rest, place, 'wish')
  const next = putEntry(rest, place, entry, 'wish')
  return old?.source.kind === 'item' ? { ...next, bench: [old, ...next.bench] } : next
}

/** Lays an item on the bench, a new one or one that was worn or wished. */
export function benchEntry(set: GearSet, entry: GearEntry): GearSet {
  const rest = removeEntry(set, entry.id)
  return { ...rest, bench: [entry, ...rest.bench] }
}

/** Note and cost of another entry, where this one has none. */
export function withExtrasOf(entry: GearEntry, { note, cost }: GearExtras): GearEntry {
  return withExtras(entry, { note: entry.note ?? note, cost: entry.cost ?? cost })
}

/** Nothing may fall off the bench, so such a change must not be made. */
export const isBenchOverfull = (set: GearSet): boolean => set.bench.length > MAX_GEAR_BENCH

const jewelsIn = (set: GearSet, role: GearRole) => (role === 'wish' ? set.wishes[JEWELS] ?? [] : set.jewels).length
/** Worn and wished jewels do not take room from each other. */
export const hasJewelRoom = (set: GearSet, role: GearRole): boolean => jewelsIn(set, role) < MAX_GEAR_JEWELS
/** The same as for the bench. */
export const isJewelsOverfull = (set: GearSet): boolean => (['worn', 'wish'] as const).some(role => jewelsIn(set, role) > MAX_GEAR_JEWELS)

export function removeEntry(set: GearSet, id: string): GearSet {
  return {
    ...set,
    slots: Object.fromEntries(Object.entries(set.slots).filter(([, entry]) => entry.id !== id)),
    wishes: mapWishes(set.wishes, entries => entries.filter(entry => entry.id !== id)),
    jewels: set.jewels.filter(entry => entry.id !== id),
    bench: set.bench.filter(entry => entry.id !== id)
  }
}

export type GearExtras = Partial<Pick<GearEntry, 'note' | 'cost'>>

/** Sets or, with `undefined`, clears note and cost. */
function withExtras(entry: GearEntry, extras: GearExtras): GearEntry {
  const { note, cost, ...rest } = { ...entry, ...extras }
  return { ...rest, ...(note ? { note } : {}), ...(cost ? { cost } : {}) }
}

/** Changes note and cost, and the item or what a wish asks for. */
export function editEntry(set: GearSet, id: string, { source, ...extras }: GearExtras & Partial<Pick<GearEntry, 'source'>>): GearSet {
  const edit = (entry: GearEntry) => entry.id === id ? withExtras(source ? { ...entry, source } : entry, extras) : entry
  return {
    ...set,
    slots: mapSlots(set.slots, edit),
    wishes: mapWishes(set.wishes, entries => entries.map(edit)),
    jewels: set.jewels.map(edit),
    bench: set.bench.map(edit)
  }
}

/** Settings of the character; `undefined` goes back to the defaults. */
export function withCharacter({ character: _, ...set }: GearSet, character?: GearCharacter): GearSet {
  return character ? { ...set, character } : set
}

// Changing the list of sets

export function replaceSet(store: ArmouryStore, next: GearSet): ArmouryStore {
  return { ...store, sets: store.sets.map(set => set.id === next.id ? next : set) }
}

/** Adds sets behind the others and opens the first new one; what is over the limit is left out. */
export function addSets(store: ArmouryStore, added: GearSet[]): ArmouryStore {
  const fitting = added.slice(0, Math.max(0, MAX_GEAR_SETS - store.sets.length))
  return fitting[0] ? { ...store, activeSet: fitting[0].id, sets: [...store.sets, ...fitting] } : store
}

/** A set of its own with the same content, so changes of one do not reach the other. */
export function copyGearSet(set: GearSet, name: string): GearSet {
  const copy = (entry: GearEntry): GearEntry => ({ ...entry, id: createId() })
  return {
    ...createGearSet(name),
    weaponSet: set.weaponSet,
    slots: mapSlots(set.slots, copy),
    wishes: mapWishes(set.wishes, entries => entries.map(copy)),
    jewels: set.jewels.map(copy),
    bench: set.bench.map(copy),
    ...(set.character ? { character: set.character } : {})
  }
}

/** Opens the neighbour of the deleted set; deleting the last one leaves an empty one. */
export function deleteSet(store: ArmouryStore, id: string): ArmouryStore {
  const at = store.sets.findIndex(set => set.id === id)
  if (at < 0) return store
  const sets = store.sets.filter(set => set.id !== id)
  if (!sets.length) sets.push(createGearSet())
  return { ...store, sets, activeSet: store.activeSet === id ? sets[Math.min(at, sets.length - 1)]!.id : store.activeSet }
}

/** `name`, or with a number when it is taken. */
export function freeSetName(name: string, taken: readonly string[]): string {
  const base = cleanName(name)
  if (!base || !taken.includes(base)) return base
  let number = 2
  const numbered = () => `${base.slice(0, MAX_GEAR_NAME_LENGTH - 5).trim()} (${number})`
  while (taken.includes(numbered())) number++
  return numbered()
}

// Undo

/**
 * Takes back what one change did to a list and keeps everything that happened to it since.
 * `revert` = an entry that existed before and after, `isKept` = an added entry that must not go any more.
 */
function revertList<T extends { id: string }>(
  current: T[], before: T[], after: T[],
  revert: (current: T, before: T, after: T) => T,
  isKept: (current: T, after: T) => boolean = () => false
): T[] {
  const find = (list: T[], id: string) => list.find(entry => entry.id === id)
  const result = current.flatMap((entry) => {
    const [old, changed] = [find(before, entry.id), find(after, entry.id)]
    if (!changed || old === changed) return [entry]
    if (!old) return isKept(entry, changed) ? [entry] : []
    return [revert(entry, old, changed)]
  })
  before.forEach((entry, at) => {
    if (!find(after, entry.id) && !find(result, entry.id)) result.splice(at, 0, entry)
  })
  return result
}

function revertEntry(current: GearEntry, before: GearEntry, after: GearEntry): GearEntry {
  const source = before.source === after.source ? current.source : before.source
  return withExtras({ ...current, source }, {
    note: before.note === after.note ? current.note : before.note,
    cost: before.cost === after.cost ? current.cost : before.cost
  })
}

/** Place of every entry; moves between slots, wishes, jewels and bench are changes of it. */
function entryPlaces(set: GearSet): Map<string, string> {
  return new Map([
    ...Object.entries(set.slots).map(([slot, { id }]) => [id, slot] as const),
    ...Object.entries(set.wishes).flatMap(([slot, entries]) => entries.map(({ id }) => [id, `wish.${slot}`] as const)),
    ...set.jewels.map(({ id }) => [id, JEWELS] as const),
    ...set.bench.map(({ id }) => [id, BENCH] as const)
  ])
}

/**
 * Taken back as a whole or not at all: an item must neither get lost nor be there twice because something else
 * was moved into its place since.
 */
function revertSet(current: GearSet, before: GearSet, after: GearSet): GearSet {
  const [now, old, changed] = [current, before, after].map(entryPlaces) as [Map<string, string>, Map<string, string>, Map<string, string>]
  const moved = new Set([...old.keys(), ...changed.keys()].filter(id => old.get(id) !== changed.get(id)))
  const revertSlot = (slot: GearSlotId) => before.slots[slot]?.id === after.slots[slot]?.id ? current.slots[slot] : before.slots[slot]
  const isFree = (slot: GearSlotId) => !current.slots[slot] || revertSlot(slot) === current.slots[slot] || moved.has(current.slots[slot].id)

  const own = new Map([...allEntries(before), ...allEntries(current)].map(entry => [entry.id, entry]))
  const [givenBefore, givenAfter] = [before, after].map(set => new Map(allEntries(set).map(entry => [entry.id, entry]))) as [Map<string, GearEntry>, Map<string, GearEntry>]
  /** As it is now, without what the change did to its note, cost, text or search. */
  const latest = ({ id }: GearEntry) => {
    const [entry, from, to] = [own.get(id)!, givenBefore.get(id), givenAfter.get(id)]
    return from && to && from !== to ? revertEntry(entry, from, to) : entry
  }
  const revertEntries = (entries: GearEntry[], from: GearEntry[], to: GearEntry[]) => revertList(entries, from, to, entry => entry).map(latest)
  const next: GearSet = withCharacter({
    ...current,
    name: before.name === after.name ? current.name : before.name,
    slots: Object.fromEntries(GEAR_SLOT_IDS.flatMap((slot) => {
      const entry = revertSlot(slot)
      return entry ? [[slot, latest(entry)]] : []
    })),
    wishes: mapWishes(current.wishes, (entries, place) => revertEntries(entries, before.wishes[place] ?? [], after.wishes[place] ?? [])),
    jewels: revertEntries(current.jewels, before.jewels, after.jewels),
    bench: revertEntries(current.bench, before.bench, after.bench)
  }, revertCharacter(current.character, before.character, after.character))
  const isPossible = [...moved].every(id => now.get(id) === changed.get(id))
    && GEAR_SLOT_IDS.every(slot => isFree(slot) && (next.wishes[slot]?.length ?? 0) <= MAX_GEAR_WISHES)
    && !isJewelsOverfull(next) && !isBenchOverfull(next)
  return isPossible ? next : current
}

/** What a new set has got since. */
const contentOf = (set: GearSet) => JSON.stringify([allEntries(set).map(({ id }) => id), set.character])

/**
 * Undoes the change from `before` to `after`, also when others came after it. Items that were put in the same place
 * since stay; then there can be nothing left to undo.
 */
export function revertChange(current: ArmouryStore, before: ArmouryStore, after: ArmouryStore): ArmouryStore {
  const sets = revertList(current.sets, before.sets, after.sets, revertSet, (now, added) => contentOf(now) !== contentOf(added))
  if (!sets.length) return emptyArmoury()
  const wanted = before.activeSet === after.activeSet ? current.activeSet : before.activeSet
  return { ...current, sets, activeSet: sets.find(set => set.id === wanted)?.id ?? sets[0]!.id }
}

// Files and links

/** An entry outside of this browser: ids and times only mean something here. */
export type GivenGearEntry = Omit<GearEntry, 'id' | 'addedAt'> & Partial<Pick<GearEntry, 'id' | 'addedAt'>>
/** A set for somebody else, read with `readGivenSets`. Whatever is empty can be missing. */
export interface GivenGearSet extends Partial<Omit<GearSet, 'slots' | 'wishes' | 'jewels' | 'bench'>> {
  slots?: Partial<Record<GearSlotId, GivenGearEntry>>
  wishes?: Partial<Record<GearPlace, GivenGearEntry[]>>
  jewels?: GivenGearEntry[]
  bench?: GivenGearEntry[]
}

export function buildArmouryExport(sets: GivenGearSet[]): string {
  return JSON.stringify({ format: EXPORT_FORMAT, version: 1, sets }, null, 2)
}

const countEntries = (value: unknown): number => {
  if (!isRecord(value)) return 0
  const lengthOf = (list: unknown) => Array.isArray(list) ? list.length : 0
  const entriesIn = (slots: unknown) => isRecord(slots) ? Object.values(slots).flat().length : 0
  return entriesIn(value.slots) + entriesIn(value.wishes) + lengthOf(value.jewels) + lengthOf(value.bench)
}

/**
 * Sets of a file or a link, which can come from anybody. They get new ids, so they never replace own ones.
 * `skipped` = entries that could not be taken over.
 */
export function readGivenSets(given: unknown[]): { sets: GearSet[], skipped: number } {
  const sets = parseGearSets(given).map(set => copyGearSet({
    ...set,
    slots: Object.fromEntries(Object.entries(set.slots).filter(([slot, entry]) => fitsGearPlace(entry.source, slot as GearSlotId))),
    wishes: mapWishes(set.wishes, (entries, place) => entries.filter(entry => fitsGearPlace(entry.source, place))),
    jewels: set.jewels.filter(entry => fitsGearPlace(entry.source, JEWELS)),
    bench: set.bench.filter(({ source }) => gearKindOf(gearClassOf(source) ?? ''))
  }, set.name))
  const sum = (list: unknown[]) => list.reduce<number>((total, set) => total + countEntries(set), 0)
  return { sets, skipped: sum(given) - sum(sets) }
}

/** Sets of an export file; `null` for any other file. */
export function parseArmouryImport(text: string): { sets: GearSet[], skipped: number } | null {
  const file = parseJson(text)
  if (file?.format !== EXPORT_FORMAT || !Array.isArray(file.sets)) return null
  const found = readGivenSets(file.sets)
  return found.sets.length ? found : null
}

// What to look at; nothing of it is forbidden

export type GearNotice
  = { kind: 'quiverWithoutBow', slot: GearSlotId, set: WeaponSet }
    | { kind: 'jewelLimit', entryIds: string[], name: string, count: number, limit: number }

export function gearNotices(set: GearSet): GearNotice[] {
  const read = (entry?: GearEntry) => {
    const result = entry?.source.kind === 'item' ? parseItemText(entry.source.text) : undefined
    return result?.ok ? result.item : undefined
  }
  const notices: GearNotice[] = []
  for (const slot of GEAR_SLOT_IDS) {
    const weapon = weaponSlotOf(slot)
    const entry = set.slots[slot]
    if (weapon?.hand !== 'off' || !entry || gearClassOf(entry.source) !== 'Quivers') continue
    const hand = weaponSlot('main', weapon.set)
    const main = set.slots[hand]
    const hasBow = main
      ? gearClassOf(main.source) === 'Bows'
      // A bow that is still missing is known already, and a wish for anything can become one.
      : set.wishes[hand]?.some(({ source }) => gearClassOf(source) === 'Bows' || (source.kind === 'wish' && !gearClassOf(source)))
    if (!hasBow) notices.push({ kind: 'quiverWithoutBow', slot, set: weapon.set })
  }

  const limited = new Map<string, { limit: number, entryIds: string[] }>()
  for (const entry of set.jewels) {
    const jewel = read(entry)
    if (!jewel?.limit || !jewel.name) continue
    const known = limited.get(jewel.name) ?? { limit: jewel.limit, entryIds: [] }
    limited.set(jewel.name, { ...known, entryIds: [...known.entryIds, entry.id] })
  }
  for (const [name, { limit, entryIds }] of limited) {
    if (entryIds.length > limit) notices.push({ kind: 'jewelLimit', entryIds, name, count: entryIds.length, limit })
  }
  return notices
}
