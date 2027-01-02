import { STAT_SCOPE_SUFFIX, type TradeStatIndex } from '~~/shared/utils/tradeStats'
import { GEAR_SLOT_IDS, JEWELS, WEAPON_SETS, weaponSlot, weaponSlotOf, type GearPlace, type WeaponSet } from './gearSlots'
import { wishedEntries, wornEntries, type GearEntry, type GearSet } from './gearStore'
import { readGearWish } from './gearWish'
import { itemClassOf, itemSlotKind, needsBothHands } from './itemClasses'
import {
  effectiveMinMatches,
  isActiveRow,
  isContained,
  isStatRow,
  joinedText,
  labelRow,
  PROPERTIES,
  rowLimit,
  searchedStat,
  sumOf,
  totalsOf,
  type ItemEditorRow,
  type ItemEditorState,
  type ItemPropertyId,
  type ItemTotalId
} from './itemEditor'
import { listedText, SKILL_LINE, type PastedItem } from './itemPreview'
import { ITEM_ATTRIBUTES, ITEM_REQUIREMENTS, parseItemText, type ItemModKind, type ItemRequirement } from './itemText'
import { labelTheme, MOD_THEMES, modTheme, type ModTheme } from './modThemes'
import { matchItemMods, modValues, type MatchedMod, type TradeStat } from './tradeStatMatch'

// Reading the entries of a set

/** What an entry holds, wherever it is. */
export interface ReadEntry {
  id: string
  /** An item, also a wished one. Missing like `search` when the entry cannot be read. */
  pasted?: PastedItem
  /** What a wish asks for. */
  search?: ItemEditorState
}

/** An item or a wish of a set, read once for sums, requirements and search. */
export interface ReadGear extends ReadEntry {
  place: GearPlace
  isWish: boolean
}

export interface GearStatList { index: TradeStatIndex, stats: TradeStat[] }

export function readEntry({ id, source }: GearEntry, list: GearStatList): ReadEntry {
  if (source.kind === 'wish') return { id, search: readGearWish(source.search, list) ?? undefined }
  const result = parseItemText(source.text)
  return { id, pasted: result.ok ? { item: result.item, mods: matchItemMods(result.item, list.index) } : undefined }
}

export function readGear(place: GearPlace, entry: GearEntry, isWish: boolean, list: GearStatList): ReadGear {
  return { ...readEntry(entry, list), place, isWish: isWish || entry.source.kind === 'wish' }
}

/** Everything that is worn or wished for, of all weapon sets. */
export function readGearSet(set: GearSet, list: GearStatList): ReadGear[] {
  return [
    ...wornEntries(set).map(({ place, entry }) => readGear(place, entry, false, list)),
    ...wishedEntries(set).map(({ place, entry }) => readGear(place, entry, true, list))
  ]
}

const placeOrder = (place: GearPlace) => place === JEWELS ? GEAR_SLOT_IDS.length : GEAR_SLOT_IDS.indexOf(place)
const weaponSetOf = (place: GearPlace) => place === JEWELS ? undefined : weaponSlotOf(place)?.set

/**
 * What counts at the same time: the weapons of one set and everything else. With wishes each of them stands in for
 * the item of its slot; wished jewels have no place and come on top.
 */
export function countedGear(sources: ReadGear[], weaponSet: WeaponSet, withWishes = false): ReadGear[] {
  const wished = new Map(withWishes ? sources.filter(({ isWish }) => isWish).reverse().map(source => [source.place, source.id]) : [])
  return sources.filter(({ id, place, isWish }) => {
    if ((weaponSetOf(place) ?? weaponSet) !== weaponSet) return false
    if (place === JEWELS) return withWishes || !isWish
    return wished.has(place) ? wished.get(place) === id : !isWish
  }).sort((a, b) => placeOrder(a.place) - placeOrder(b.place))
}

/** Weapon sets with something in at least one hand. */
export function usedWeaponSets(sources: ReadGear[], withWishes = false): WeaponSet[] {
  return WEAPON_SETS.filter(set => countedGear(sources, set, withWishes).some(({ place }) => weaponSetOf(place) === set))
}

export const classOf = ({ pasted, search }: ReadGear) => pasted?.item.itemClass ?? itemClassOf(search?.category ?? '') ?? ''

/** A wished two-handed weapon next to something else in the other hand, or the other way round: both are counted. */
export function hasHandsConflict(counted: ReadGear[], weaponSet: WeaponSet): boolean {
  const [main, off] = (['main', 'off'] as const).map(hand => counted.find(({ place }) => place === weaponSlot(hand, weaponSet)))
  return Boolean(main && off && (main.isWish || off.isWish) && needsBothHands(classOf(main), classOf(off)))
}

// Sums

/** Values with a translated name (`itemEditor.filters.<label>`); flat energy shield of jewellery is part of `es`. */
export type GearStatLabel = ItemPropertyId | Exclude<ItemTotalId, 'energyShield'>

/** Why values of several items stay next to each other: they only count under a condition, multiply or belong to one item. */
export type GearStatScope = 'condition' | 'multiplier' | 'radius' | 'item'

/** A wish only says how much something is at least or at most. */
export type ValueLimit = 'min' | 'max'

/** What one item or wish contributes. */
export interface GearStatPart {
  source: ReadGear
  /** Line of the item; missing for its own values like armour. */
  text?: string
  /** One per number of the stat, empty when it has none or a wish does not say how much. */
  values: number[]
  limit?: ValueLimit
}

export interface GearStat {
  /** The same stat has the same key in every sum, so two of them can be compared. */
  key: string
  /** Flasks and charms only work while they are used. */
  group: 'gear' | 'flask'
  theme: ModTheme
  label?: GearStatLabel
  /** Wording of GGG with `#` for the numbers, for everything without a label. */
  statText?: string
  /** The line with its sum; missing with a label and when nothing is added up. */
  text?: string
  /** The sum, `null` when the parts are only listed: see `scope` and the limits of wishes. */
  values: number[] | null
  limit?: ValueLimit
  scope?: GearStatScope
  percent: boolean
  decimals: number
  parts: GearStatPart[]
}

/** Something that is missing in the sums. */
export type GearStatGap
  /** The entry cannot be read, or the item is not identified yet. */
  = { kind: 'unreadable' | 'unidentified', source: ReadGear }
  /** Lines nobody knows the stat of. */
    | { kind: 'lines', source: ReadGear, lines: string[] }
  /** The wish leaves open which of its conditions have to be met. */
    | { kind: 'someOf', source: ReadGear, count: number }
  /** The wish asks for a sum, but not for its parts: elemental resistance without naming the elements. */
    | { kind: 'sumOnly', source: ReadGear, label: 'elementalResistance' | 'allAttributes' }

export interface GearStats {
  stats: GearStat[]
  gaps: GearStatGap[]
}

/** Values of weapons and shields: two weapons do not add up. */
const SINGLE_PROPERTIES = new Set<ItemPropertyId>(['pdps', 'edps', 'crit', 'aps', 'reload_time', 'block'])
/** Values that belong together, in the order they are shown. */
const LABEL_BLOCKS = {
  defence: ['life', 'mana', 'ar', 'ev', 'es', 'ward', 'block'],
  damage: ['pdps', 'edps', 'crit', 'aps', 'reload_time'],
  resistance: ['fireResistance', 'coldResistance', 'lightningResistance', 'elementalResistance', 'chaosResistance'],
  other: ['strength', 'dexterity', 'intelligence', 'allAttributes', 'movementSpeed', 'spirit']
} as const satisfies Record<string, readonly GearStatLabel[]>
export type GearStatBlock = keyof typeof LABEL_BLOCKS
const LABEL_ORDER: readonly GearStatLabel[] = Object.values(LABEL_BLOCKS).flat()
const ELEMENTS = ['fireResistance', 'coldResistance', 'lightningResistance'] as const
/** Values an item can also give without having them itself, like the energy shield of an amulet. */
const FLAT_VALUES: Record<string, GearStatLabel[]> = {
  '# to armour': ['ar'],
  '# to evasion rating': ['ev'],
  '# to armour and evasion rating': ['ar', 'ev'],
  '# to maximum energy shield': ['es'],
  '# to maximum runic ward': ['ward'],
  '# to spirit': ['spirit']
}
const LOCAL_SPIRIT = /^#%? (?:to|increased) spirit$/
/** Part of the requirements the text names. */
const LOCAL_REQUIREMENTS = /^(?:#% increased|has no) attribute requirements$/
const CONDITION = /^bonded:|\b(?:while|when|whenever|if|during|after|until|recently|for (?:each|every)|against(?! you\b)|per (?!second\b(?! per)|use\b|enemy (?:killed|hit)\b))/
const THIS_ITEM = /\bthis (?:weapon|item)\b|^can have # additional crafted/
const MULTIPLIER = /\b(?:more|less)\b/
const RADIUS = /\bin radius\b/

/** Stat text without upper case and additions like `(Local)`, as in `totalsOf`. */
const clean = (statText: string) => statText.replace(STAT_SCOPE_SUFFIX, '').toLowerCase()

/** The named values a mod counts for: "to all Attributes" for each of them, "to all Elemental Resistances" also for the sum. */
export function gearLabelsOf(statText: string): Array<[GearStatLabel, number]> {
  const text = clean(statText)
  if (FLAT_VALUES[text]) return FLAT_VALUES[text].map(label => [label, 1])
  return (Object.entries(totalsOf(text)) as Array<[ItemTotalId, number]>).flatMap(([id, share]): Array<[GearStatLabel, number]> => {
    if (id === 'allAttributes') return ITEM_ATTRIBUTES.map(attribute => [attribute, share])
    return id === 'energyShield' ? [['es', share]] : [[id, share]]
  })
}

function scopeOf(statText: string, kind: ItemModKind | undefined, isLocal: boolean): GearStatScope | undefined {
  const text = clean(statText)
  if (isLocal || kind === 'skill' || THIS_ITEM.test(text)) return 'item'
  if (RADIUS.test(text)) return 'radius'
  if (CONDITION.test(text)) return 'condition'
  return MULTIPLIER.test(text) ? 'multiplier' : undefined
}

/** What is there only works while it is used. */
export const isFlaskPlace = (place: GearPlace) => place !== JEWELS && ['lifeFlask', 'manaFlask', 'charm'].some(name => place.startsWith(name))

type OpenStat = Pick<GearStat, 'key' | 'group' | 'theme' | 'label' | 'statText' | 'scope' | 'percent' | 'decimals' | 'parts'>

interface TextOptions {
  kind?: ItemModKind
  isLocal?: boolean
  decimals?: number
  /** Keeps apart what looks the same and is not: a mean and the two numbers it stands for. */
  isMean?: boolean
}

/** Collects the parts of every stat, in any order. */
function createCollector() {
  const stats = new Map<string, OpenStat>()

  function add(stat: Omit<OpenStat, 'parts'>, part: GearStatPart) {
    const known = stats.get(stat.key) ?? { ...stat, parts: [] }
    stats.set(stat.key, { ...known, decimals: Math.max(known.decimals, stat.decimals), parts: [...known.parts, part] })
  }

  function addLabel(label: GearStatLabel, part: GearStatPart, decimals = 0) {
    const isSingle = SINGLE_PROPERTIES.has(label as ItemPropertyId)
    add({
      key: label,
      group: 'gear',
      theme: labelTheme(label),
      label,
      ...(isSingle ? { scope: 'item' } : {}),
      percent: labelRow('property', label).percent,
      decimals
    }, part)
  }

  function addText(statText: string, part: GearStatPart, { kind, isLocal = false, decimals = 0, isMean = false }: TextOptions = {}) {
    const isFlask = isFlaskPlace(part.source.place)
    const text = statText.replace(STAT_SCOPE_SUFFIX, '')
    add({
      key: [isFlask ? 'flask' : isLocal ? 'item' : 'mod', isMean ? 'mean' : '', clean(text)].filter(Boolean).join(':'),
      group: isFlask ? 'flask' : 'gear',
      theme: modTheme(text, kind),
      statText: text,
      scope: isFlask ? 'item' : scopeOf(text, kind, isLocal),
      percent: text.includes('#%'),
      decimals
    }, part)
  }

  return { stats, addLabel, addText }
}
type StatCollector = ReturnType<typeof createCollector>

function addItem(collector: StatCollector, source: ReadGear, { item, mods }: PastedItem) {
  const slot = itemSlotKind(item.itemClass)
  const isFlask = isFlaskPlace(source.place)
  const { properties } = item
  for (const { id, read, decimals } of PROPERTIES) {
    const value = properties[read]
    if (value) collector.addLabel(id, { source, values: [value] }, decimals)
  }
  for (const text of item.usage) {
    if (mods.matched.some(mod => mod.text === text)) continue
    const values = (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map(value => Number(value.replace(',', '.')))
    collector.addText(text.replace(/\d+(?:[.,]\d+)?/g, '#'), { source, text, values }, { decimals: text.match(/\d[.,](\d+)/)?.[1]?.length })
  }
  for (const line of mods.ignored) {
    if (SKILL_LINE.test(line)) collector.addText(line, { source, text: line, values: [] }, { kind: 'skill' })
  }

  const hasOwnValues = PROPERTIES.some(({ read }) => properties[read] !== undefined)
  /** Part of a value the text names, so it would count twice. */
  const isCounted = ({ statText }: MatchedMod) => {
    const text = clean(statText)
    if (LOCAL_REQUIREMENTS.test(text)) return item.requirements.length > 0
    return LOCAL_SPIRIT.test(text) ? properties.spirit !== undefined : hasOwnValues && isContained(statText, slot)
  }
  for (const mod of mods.matched) {
    if (isCounted(mod)) continue
    const part = { source, text: mod.text, values: modValues(mod) }
    const labels = isFlask || mod.value === undefined ? [] : gearLabelsOf(mod.statText)
    for (const [label, share] of labels) collector.addLabel(label, { ...part, values: [mod.value! * share] }, mod.decimals)
    if (labels.length) continue
    const isLocal = slot !== 'other' && mod.localIds.length > 0 && searchedStat(mod, slot).local
    collector.addText(mod.statText, part, { kind: mod.kind, isLocal, decimals: mod.decimals })
  }
}

type LeastValues = Partial<Record<GearStatLabel, number>>

/**
 * What a wish asks for, as the least the item will have. Several conditions can mean the same mod, so the highest
 * limit counts where adding them up could be too much. A sum like the total elemental resistance stays a sum.
 */
function addWish(collector: StatCollector, source: ReadGear, state: ItemEditorState): GearStatGap[] {
  const slot = itemSlotKind(classOf(source))
  const least: LeastValues = {}
  const decimals: LeastValues = {}
  const raise = (label: GearStatLabel, value: number | undefined, places: number) => {
    if (value === undefined) return
    least[label] = Math.max(least[label] ?? -Infinity, value)
    decimals[label] = Math.max(decimals[label] ?? 0, places)
  }
  const isSomeOf = effectiveMinMatches(state) > 0
  const byText = new Map<string, ItemEditorRow>()
  for (const row of state.rows) {
    if (!isActiveRow(row) || row.group === 'item' || (isSomeOf && isStatRow(row))) continue
    const limit = (side: 'min' | 'max') => rowLimit(row, side, state.looseness)
    if (row.group !== 'mod') {
      const label = row.label === 'energyShield' ? 'es' : row.label as GearStatLabel
      if (limit('min') !== undefined) raise(label, limit('min'), row.decimals)
      else collector.addLabel(label, { source, values: limit('max') === undefined ? [] : [limit('max')!], limit: limit('max') === undefined ? 'min' : 'max' }, row.decimals)
      continue
    }
    const key = clean(row.statText ?? row.text ?? '')
    const other = byText.get(key)
    if (!other || (limit('min') ?? -Infinity) > (rowLimit(other, 'min', state.looseness) ?? -Infinity)) byText.set(key, row)
  }

  const added: LeastValues = {}
  for (const row of byText.values()) {
    const statText = (row.statText ?? row.text ?? '').replace(STAT_SCOPE_SUFFIX, '')
    const [min, max] = [rowLimit(row, 'min', state.looseness), rowLimit(row, 'max', state.looseness)]
    const isLocal = slot !== 'other' && (row.local || isContained(statText, slot))
    const labels = isLocal || isFlaskPlace(source.place) || min === undefined ? [] : gearLabelsOf(statText)
    for (const [label, share] of labels) {
      added[label] = (added[label] ?? 0) + min! * share
      decimals[label] = Math.max(decimals[label] ?? 0, row.decimals)
    }
    if (labels.length) continue
    const value = min ?? max
    // "Adds # to #" is searched by its mean, which says nothing about the two numbers.
    const isMean = statText.split('#').length > 2
    collector.addText(statText, { source, text: listedText(row, state.looseness), values: value === undefined ? [] : [value], limit: min === undefined && max !== undefined ? 'max' : 'min' }, { kind: row.origin, isLocal, decimals: row.decimals, isMean })
  }
  for (const [label, value] of Object.entries(added) as Array<[GearStatLabel, number]>) raise(label, value, 0)
  const elements = sumOf(ELEMENTS.map(label => least[label] ?? 0))
  const openSums = [...((least.elementalResistance ?? 0) > elements ? ['elementalResistance' as const] : []), ...(least.allAttributes === undefined ? [] : ['allAttributes' as const])]
  if (elements) raise('elementalResistance', elements, 0)
  for (const [label, value] of Object.entries(least) as Array<[GearStatLabel, number]>) collector.addLabel(label, { source, values: [value], limit: 'min' }, decimals[label])
  return openSums.map(label => ({ kind: 'sumOnly', source, label }))
}

function finishStat(stat: OpenStat): GearStat {
  const { parts, statText, scope } = stat
  const numbers = statText === undefined ? 1 : statText.split('#').length - 1
  const isMean = parts.some(({ limit, values }) => limit && numbers > 1 && values.length === 1)
  const count = isMean ? 1 : numbers
  const known = parts.filter(({ values }) => values.length > 0)
  const canAdd = parts.length === 1 || (!scope && parts.every(({ limit, values }) => limit !== 'max' && (values.length === count || (limit && !values.length))))
  const values = canAdd && known.length ? known[0]!.values.map((_, at) => sumOf(known.map(part => part.values[at]!))) : null
  const limit = values && (parts.find(part => part.limit === 'max') ?? parts.find(part => part.limit === 'min'))?.limit
  const texts = known.map(part => part.text!)
  const text = statText === undefined ? undefined : parts.length === 1 ? parts[0]!.text : values && !isMean ? joinedText(texts, statText, values) : undefined
  return { ...stat, values, ...(limit ? { limit } : {}), ...(text === undefined ? {} : { text }) }
}

const THEME_ORDER = Object.keys(MOD_THEMES) as ModTheme[]
const byOrder = (a: GearStat, b: GearStat) => THEME_ORDER.indexOf(a.theme) - THEME_ORDER.indexOf(b.theme)
  || (a.label ? LABEL_ORDER.indexOf(a.label) : LABEL_ORDER.length) - (b.label ? LABEL_ORDER.indexOf(b.label) : LABEL_ORDER.length)
  || a.key.localeCompare(b.key, 'en')

function gapsOf(source: ReadGear): GearStatGap[] {
  const { pasted, search } = source
  if (!pasted && !search) return [{ kind: 'unreadable', source }]
  const lines = pasted ? pasted.mods.unmatched.map(({ text }) => text).filter(text => !pasted.item.usage.includes(text)) : search!.unmatched
  const count = search ? effectiveMinMatches(search) : 0
  return [
    ...(pasted?.item.unidentified ? [{ kind: 'unidentified' as const, source }] : []),
    ...(lines.length ? [{ kind: 'lines' as const, source, lines }] : []),
    ...(count ? [{ kind: 'someOf' as const, source, count }] : [])
  ]
}

/** What these items and wishes give together, see `countedGear`. Only what their texts say, nothing is estimated. */
export function buildGearStats(counted: ReadGear[]): GearStats {
  const collector = createCollector()
  const gaps = counted.flatMap((source) => {
    if (source.pasted) addItem(collector, source, source.pasted)
    return [...gapsOf(source), ...(source.search ? addWish(collector, source, source.search) : [])]
  })
  return { stats: [...collector.stats.values()].map(finishStat).sort(byOrder), gaps }
}

export function gearStatOf({ stats }: GearStats, label: GearStatLabel): GearStat | undefined {
  return stats.find(stat => stat.label === label)
}

/** The named values of the gear in their blocks; empty ones are left out. */
export function gearStatBlocks({ stats }: GearStats): Array<{ block: GearStatBlock, stats: GearStat[] }> {
  return (Object.entries(LABEL_BLOCKS) as Array<[GearStatBlock, readonly GearStatLabel[]]>).flatMap(([block, labels]) => {
    const own = labels.flatMap(label => stats.filter(stat => stat.group === 'gear' && stat.label === label))
    return own.length ? [{ block, stats: own }] : []
  })
}

// Comparing sums

/** What `b - a` says: at least 90 instead of exactly 80 is at least 10 more; two limits only say something when they point apart. */
export function limitOfDifference(a?: ValueLimit, b?: ValueLimit): ValueLimit | 'open' | undefined {
  const turned = a && (a === 'min' ? 'max' : 'min')
  if (turned && b) return turned === b ? b : 'open'
  return turned ?? b
}

/** One stat in several sums, in their order; missing where nothing has it. */
export interface GearStatComparison {
  stat: GearStat
  columns: Array<GearStat | undefined>
}

const fingerprint = (stat?: GearStat) => stat && JSON.stringify([
  stat.limit,
  stat.values ?? stat.parts.map(({ text, values, limit }) => JSON.stringify([values.length ? values : text, limit])).sort()
])

/** The stats that are not the same in all of the sums: weapon sets, or the gear with and without an item. */
export function compareGearStats(sums: GearStats[]): GearStatComparison[] {
  const keys = new Map<string, GearStat>()
  for (const stat of sums.flatMap(({ stats }) => stats)) {
    if (!keys.has(stat.key)) keys.set(stat.key, stat)
  }
  return [...keys.values()].sort(byOrder).flatMap((stat) => {
    const columns = sums.map(({ stats }) => stats.find(({ key }) => key === stat.key))
    return new Set(columns.map(fingerprint)).size > 1 ? [{ stat, columns }] : []
  })
}

/** At least one value is only known as the least or the most. */
export function hasLimits(comparisons: GearStatComparison[]): boolean {
  return comparisons.some(({ columns }) => columns.some(column => column?.limit ?? column?.parts.some(({ limit }) => limit)))
}

// Requirements

export interface GearNeed {
  requirement: ItemRequirement
  /** The highest of all items. */
  value: number
  /** Items that need that much. */
  sources: ReadGear[]
}

/** The highest level and attributes the items need; searches do not tell theirs. */
export function gearNeeds(counted: ReadGear[]): GearNeed[] {
  return ITEM_REQUIREMENTS.flatMap((requirement) => {
    const needs = counted.flatMap(source => (source.pasted?.item.requirements ?? []).filter(entry => entry.requirement === requirement).map(({ value }) => ({ source, value })))
    if (!needs.length) return []
    const value = Math.max(...needs.map(need => need.value))
    return [{ requirement, value, sources: needs.filter(need => need.value === value).map(({ source }) => source) }]
  })
}

/** What the character did not meet when the text was copied, which can be long ago. */
export function unmetNeeds(sources: ReadGear[]): GearNeed[] {
  return sources.flatMap(source => (source.pasted?.item.requirements ?? []).filter(({ unmet }) => unmet).map(({ requirement, value }) => ({ requirement, value, sources: [source] })))
}

/** Items whose line `Requires` is there but says nothing known. */
export function unreadNeeds(sources: ReadGear[]): ReadGear[] {
  return sources.filter(({ pasted }) => pasted?.item.requires && !pasted.item.requirements.length)
}

export interface GearNeedReport {
  needs: GearNeed[]
  /** What other weapon sets need more; a skill can change to them at any time. */
  others: Array<{ set: WeaponSet, need: GearNeed }>
  unmet: GearNeed[]
  unread: ReadGear[]
}

export function reportGearNeeds(counted: ReadGear[], weaponSet: WeaponSet, sets: Array<{ set: WeaponSet, gear: ReadGear[] }>): GearNeedReport {
  const needs = gearNeeds(counted)
  const all = [...new Map([...counted, ...sets.flatMap(({ gear }) => gear)].map(source => [source.id, source])).values()]
  const highest = ({ requirement }: GearNeed) => needs.find(need => need.requirement === requirement)?.value ?? 0
  return {
    needs,
    others: sets.filter(({ set }) => set !== weaponSet).flatMap(({ set, gear }) => gearNeeds(gear).filter(need => need.value > highest(need)).map(need => ({ set, need }))),
    unmet: unmetNeeds(all),
    unread: unreadNeeds(all)
  }
}
