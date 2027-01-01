import { isStatValue, STAT_NUMBER, STAT_SCOPE_SUFFIX } from '~~/shared/utils/tradeStats'
import { buildTradeSearchBody, type TradeEquipmentFilter, type TradeQueryParams, type TradeRange, type TradeStatFilter } from '~~/shared/utils/tradeQuery'
import { itemClassOf, itemSlotKind, tradeCategoryOf, type ItemSlotKind } from './itemClasses'
import type { ItemModKind, ItemTextProperties, ItemTextRarity, ParsedItemText } from './itemText'
import type { MatchedMod, ModMatchResult, StatOrigins, TradeStat } from './tradeStatMatch'

export const LOOSENESS_DEFAULT = 100
export const LOOSENESS_MIN = 50
export const LOOSENESS_MAX = 110
export const LOOSENESS_STEP = 5
export type EditorRowGroup = 'property' | 'total' | 'mod' | 'item'
export type ItemPropertyId = Exclude<TradeEquipmentFilter, 'rune_sockets'>
export type ItemTotalId = 'life' | 'mana' | 'energyShield' | 'elementalResistance' | 'fireResistance' | 'coldResistance' | 'lightningResistance' | 'chaosResistance' | 'strength' | 'dexterity' | 'intelligence' | 'allAttributes' | 'movementSpeed'
export type ItemDetailId = 'ilvl' | 'quality' | 'sockets'
export type EditorRowLabel = ItemPropertyId | ItemTotalId | ItemDetailId
export type EditorRarity = NonNullable<TradeQueryParams['rarity']>
export type CorruptedFilter = 'any' | 'no' | 'yes'
export type RowSide = 'min' | 'max'

export const EDITOR_RARITIES: readonly EditorRarity[] = ['any', 'nonunique', 'normal', 'magic', 'rare', 'unique']

/** One condition of the search. */
export interface ItemEditorRow {
  key: string
  group: EditorRowGroup
  /** Translated name (`itemEditor.filters.<label>`) of everything but single mods. */
  label?: EditorRowLabel
  /** Text of a single mod, from the item or from the stat list. */
  text?: string
  /** GGG's wording of a mod from an item, `#` = value. */
  statText?: string
  /** Kind of the mod on the pasted item. */
  kind?: ItemModKind
  /** Kind of mods the search accepts, one of `origins`. */
  origin?: ItemModKind
  origins?: StatOrigins
  /** GGG stat ids of totals and mods. */
  ids: string[]
  /** Value of the pasted item. */
  value?: number
  /** The value without the quality that strengthens it, see `MatchedMod`. */
  baseValue?: number
  /** Mods without a number have no limits. */
  hasValue: boolean
  /** Limits at 100 %, see `rowLimit`. */
  min?: number
  max?: number
  decimals: number
  percent: boolean
  /** Lower is better, so the item's value is a maximum. */
  upperBound: boolean
  /** Not changed by the slider (item level, sockets). */
  fixed: boolean
  /** Mods summed up in this row, for a single mod empty. */
  sources: string[]
  /** Kinds of these mods, without repeats. */
  sourceKinds?: ItemModKind[]
  /** Tier the item text names for the mod, see `ownTier`. */
  tier?: number
  /** Changes only the item it is on. */
  local?: boolean
  /** Local mod that is already part of a value of the item, e.g. local armour. */
  contained: boolean
  selected: boolean
  /** Left out for now: the sum while its parts are searched, or the parts while the sum is. */
  hidden?: boolean
}

/** Search of the item editor. Plain data, so every page can keep it where it wants. */
export interface ItemEditorState {
  name: string
  baseType: string
  /** Item class of GGG Trade; only used without a base type. */
  category: string
  rarity: EditorRarity
  corrupted: CorruptedFilter
  /** How many of the selected totals and mods a listing needs, 0 = all. */
  minMatches: number
  /** Position of the slider in percent. */
  looseness: number
  rows: ItemEditorRow[]
  /** Mods that cannot be searched. */
  unmatched: string[]
  /** The pasted item; `source` is its text, with which links and the preview know the whole item. */
  item?: { itemClass: string, rarity: ItemTextRarity, name?: string, baseType?: string, source?: string }
}

const TOTAL_STATS: Record<ItemTotalId, string> = {
  life: 'pseudo.pseudo_total_life',
  mana: 'pseudo.pseudo_total_mana',
  energyShield: 'pseudo.pseudo_total_energy_shield',
  elementalResistance: 'pseudo.pseudo_total_elemental_resistance',
  fireResistance: 'pseudo.pseudo_total_fire_resistance',
  coldResistance: 'pseudo.pseudo_total_cold_resistance',
  lightningResistance: 'pseudo.pseudo_total_lightning_resistance',
  chaosResistance: 'pseudo.pseudo_total_chaos_resistance',
  strength: 'pseudo.pseudo_total_strength',
  dexterity: 'pseudo.pseudo_total_dexterity',
  intelligence: 'pseudo.pseudo_total_intelligence',
  allAttributes: 'pseudo.pseudo_total_all_attributes',
  movementSpeed: 'pseudo.pseudo_increased_movement_speed'
}
/** English wording of the totals, like in the game. */
export const TOTAL_TEXTS: Record<ItemTotalId, string> = {
  life: '+# to maximum Life',
  mana: '+# to maximum Mana',
  energyShield: '+# to maximum Energy Shield',
  elementalResistance: '+#% total to Elemental Resistances',
  fireResistance: '+#% to Fire Resistance',
  coldResistance: '+#% to Cold Resistance',
  lightningResistance: '+#% to Lightning Resistance',
  chaosResistance: '+#% to Chaos Resistance',
  strength: '+# to Strength',
  dexterity: '+# to Dexterity',
  intelligence: '+# to Intelligence',
  allAttributes: '+# to all Attributes',
  movementSpeed: '#% increased Movement Speed'
}

const TOTAL_ORDER = Object.keys(TOTAL_STATS) as ItemTotalId[]
/** The elemental resistance is the sum of these; GGG counts implicits and "all elemental resistances" in each of them. */
const RESISTANCE_PARTS = ['fireResistance', 'coldResistance', 'lightningResistance'] as const
const RESISTANCE_SUM_KEY = 'total.elementalResistance'
const RESISTANCE_PART_KEYS = new Set<string>(RESISTANCE_PARTS.map(id => `total.${id}`))
const PERCENT_TOTALS = new Set<ItemTotalId>(['elementalResistance', ...RESISTANCE_PARTS, 'chaosResistance', 'movementSpeed'])
/** Rarely decide a price on their own. */
const OPTIONAL_TOTALS = new Set<ItemTotalId>(['mana', 'strength', 'dexterity', 'intelligence', 'allAttributes'])

export const PROPERTIES: ReadonlyArray<{ id: ItemPropertyId, read: keyof ItemTextProperties, decimals: number, percent?: boolean, selected: boolean, upperBound?: boolean }> = [
  { id: 'ar', read: 'armour', decimals: 0, selected: true },
  { id: 'ev', read: 'evasion', decimals: 0, selected: true },
  { id: 'es', read: 'energyShield', decimals: 0, selected: true },
  { id: 'ward', read: 'ward', decimals: 0, selected: true },
  { id: 'pdps', read: 'physicalDps', decimals: 0, selected: true },
  { id: 'edps', read: 'elementalDps', decimals: 0, selected: true },
  { id: 'crit', read: 'critChance', decimals: 2, percent: true, selected: false },
  { id: 'aps', read: 'attacksPerSecond', decimals: 2, selected: false },
  { id: 'reload_time', read: 'reloadTime', decimals: 2, selected: false, upperBound: true },
  { id: 'block', read: 'block', decimals: 0, percent: true, selected: false },
  { id: 'spirit', read: 'spirit', decimals: 0, selected: false }
]

/** Mods of the base type or added later, which rarely decide a price on their own. */
const OPTIONAL_KINDS = new Set<ItemModKind>(['rune', 'implicit', 'enchant', 'skill'])

const DEFENCE = '(?:armour|evasion(?: rating)?|(?:maximum )?energy shield|(?:maximum )?runic ward|block chance)'
const ARMOUR_LOCAL = new RegExp(`^#%? (?:to|increased) ${DEFENCE}(?:(?:, | and |, and )${DEFENCE})*$`, 'i')
const WEAPON_LOCAL = /^(?:adds # to # (?:physical|fire|cold|lightning) damage|#% increased (?:physical damage|attack speed|critical hit chance)|#% to critical hit chance)$/i

/** Whether the item's own values (armour, damage per second) already include the mod. */
export function isContained(statText: string, slot: ItemSlotKind): boolean {
  if (slot === 'armour') return ARMOUR_LOCAL.test(statText)
  return slot === 'weapon' && WEAPON_LOCAL.test(statText)
}

/** Share of a mod in the totals: fire and cold resistance counts for both and twice as elemental resistance. */
export function totalsOf(statText: string): Partial<Record<ItemTotalId, number>> {
  const text = statText.toLowerCase()
  if (text === '# to maximum life') return { life: 1 }
  if (text === '# to maximum mana') return { mana: 1 }
  if (text === '# to maximum energy shield') return { energyShield: 1 }
  if (text === '#% increased movement speed') return { movementSpeed: 1 }
  if (text === '#% to all elemental resistances') return { elementalResistance: 3, fireResistance: 1, coldResistance: 1, lightningResistance: 1 }
  if (text === '# to all attributes') return { allAttributes: 1 }
  const resistance = text.match(/^#% to ((?:fire|cold|lightning|chaos)(?: and (?:fire|cold|lightning|chaos))?) resistances?$/)
  if (resistance) {
    const parts = resistance[1]!.split(' and ')
    const elemental = parts.filter(part => part !== 'chaos').length
    return { ...(elemental ? { elementalResistance: elemental } : {}), ...Object.fromEntries(parts.map(part => [`${part}Resistance`, 1])) }
  }
  const attributes = text.match(/^# to ((?:strength|dexterity|intelligence)(?: and (?:strength|dexterity|intelligence))?)$/)
  if (attributes) return Object.fromEntries(attributes[1]!.split(' and ').map(id => [id, 1]))
  return {}
}

/** Totals a mod of the pasted item is summed up in. Runes can be exchanged by the buyer, so they stay on their own. */
export function modTotals(mod: MatchedMod, slot: ItemSlotKind): Array<[ItemTotalId, number]> {
  if (mod.kind === 'rune' || mod.value === undefined || isContained(mod.statText, slot)) return []
  return Object.entries(totalsOf(mod.statText)) as Array<[ItemTotalId, number]>
}

const PERCENT_LABELS = new Set<EditorRowLabel>([...PERCENT_TOTALS, 'crit', 'block', 'quality'])
const DETAILS: ItemDetailId[] = ['ilvl', 'quality', 'sockets']

/** Rows that can be added by their translated name, totals first. */
export interface EditorLabel { group: EditorRowGroup, label: EditorRowLabel }
export const LABEL_ROWS: readonly EditorLabel[] = [
  ...TOTAL_ORDER.map(label => ({ group: 'total' as const, label })),
  ...PROPERTIES.map(({ id }) => ({ group: 'property' as const, label: id })),
  ...DETAILS.map(label => ({ group: 'item' as const, label }))
]

export function labelRow(group: EditorRowGroup, label: EditorRowLabel): ItemEditorRow {
  const property = PROPERTIES.find(({ id }) => id === label)
  return {
    key: `${group}.${label}`,
    group,
    label,
    ids: group === 'total' ? [TOTAL_STATS[label as ItemTotalId]] : [],
    hasValue: true,
    decimals: property?.decimals ?? 0,
    percent: PERCENT_LABELS.has(label),
    upperBound: property?.upperBound ?? false,
    fixed: group === 'item',
    sources: [],
    contained: false,
    selected: true
  }
}

function withValue(row: ItemEditorRow, value: number, selected: boolean): ItemEditorRow {
  return { ...row, value, [row.upperBound ? 'max' : 'min']: value, selected }
}

export function isStatRow(row: ItemEditorRow): boolean {
  return row.group === 'total' || row.group === 'mod'
}

/** What the glossary explains, as the key below `itemEditor.glossary`. */
export type EditorTerm = `groups.${EditorRowGroup}` | `kinds.${ItemModKind}` | 'local' | 'tier'

/** Explanations that apply to a total or a mod: how it got onto the item, what the search accepts, whether it is local. */
export function rowTerms(row: ItemEditorRow): EditorTerm[] {
  if (row.group === 'total') return ['groups.total', ...(row.sourceKinds ?? []).filter(kind => kind !== 'explicit').map(kind => `kinds.${kind}` as const)]
  if (row.group !== 'mod') return []
  const kinds = [...new Set([row.kind, row.origin])].filter(kind => kind !== undefined)
  return [...kinds.map(kind => `kinds.${kind}` as const), ...(row.local ? ['local' as const] : [])]
}

/** Whether the search uses the row. */
export function isActiveRow(row: ItemEditorRow): boolean {
  return row.selected && !row.hidden
}

/** Limit of a row at the slider position. Both limits move the same way, so a range keeps its order. */
export function rowLimit(row: ItemEditorRow, side: RowSide, looseness: number): number | undefined {
  const base = row[side]
  if (base === undefined || row.fixed) return base
  const factor = looseness / 100
  const step = 10 ** row.decimals
  const scaled = base * limitFactor(base, row.upperBound, factor)
  // 1e-9: 1.4 * 100 is 139.99999999999997
  // `|| 0` turns -0 into 0.
  if (side === 'max') return Math.ceil(scaled * step - 1e-9) / step || 0
  const limit = Math.floor(scaled * step + 1e-9) / step
  // Never loosened to nothing: `+1 to Level` stays 1.
  return base >= 1 / step ? Math.max(1 / step, limit) : limit
}

/** Below 100 % the search gets wider: better values shrink, and grow where lower is better. */
function limitFactor(value: number, upperBound: boolean, factor: number): number {
  return (value < 0) === upperBound ? factor : 1 / factor
}

/** Sets a limit as it is typed at the slider position, so it moves along with the slider afterwards. */
export function withRowLimit(row: ItemEditorRow, side: RowSide, value: number | undefined, looseness: number): ItemEditorRow {
  if (value === undefined || !Number.isFinite(value)) return { ...row, [side]: undefined }
  const base = row.fixed ? value : value / limitFactor(value, row.upperBound, looseness / 100)
  return { ...row, [side]: base, decimals: Math.max(row.decimals, String(value).split('.')[1]?.length ?? 0) }
}

/** Both limits at once; a mod whose wording has no number can still have them. */
export function withRowLimits(row: ItemEditorRow, min: number | undefined, max: number | undefined, looseness: number): ItemEditorRow {
  const limited = withRowLimit(withRowLimit(row, 'min', min, looseness), 'max', max, looseness)
  return { ...limited, hasValue: row.hasValue || min !== undefined || max !== undefined }
}

export function withRowOrigin(row: ItemEditorRow, origin: ItemModKind): ItemEditorRow {
  const ids = row.origins?.[origin]
  return ids ? { ...row, origin, ids } : row
}

function nextModKey(rows: ItemEditorRow[]): string {
  return `mod.${Math.max(-1, ...rows.filter(row => row.group === 'mod').map(row => Number(row.key.split('.')[1]))) + 1}`
}

/** Row for an entry of the stat list; the first kind GGG lists it for unless another one is asked for. */
export function statRow(stat: TradeStat, rows: ItemEditorRow[], origin?: ItemModKind): ItemEditorRow {
  const kind = origin && stat.origins[origin] ? origin : Object.keys(stat.origins)[0] as ItemModKind
  return {
    key: nextModKey(rows),
    group: 'mod',
    text: stat.text,
    origin: kind,
    origins: stat.origins,
    ids: stat.origins[kind]!,
    hasValue: stat.text.includes('#'),
    decimals: 0,
    percent: false,
    upperBound: false,
    fixed: false,
    sources: [],
    local: stat.text.endsWith('(Local)'),
    contained: false,
    selected: true
  }
}

const sameIds = (a: ItemEditorRow, b: ItemEditorRow) => a.ids.join() === b.ids.join()

/** Adds a row; one that is already there is selected instead. */
export function addRow(state: ItemEditorState, row: ItemEditorRow): ItemEditorState {
  const existing = state.rows.find(entry => entry.key === row.key || (isStatRow(row) && isStatRow(entry) && sameIds(entry, row)))
  return existing
    ? { ...state, rows: state.rows.map(entry => entry === existing ? { ...entry, selected: true, hidden: false } : entry) }
    : { ...state, rows: [...state.rows, row] }
}

/** What can be done with a row: search the parts of the elemental resistance instead of the sum, or go back. */
export function rowAction(state: ItemEditorState, row: ItemEditorRow): 'split' | 'merge' | null {
  if (row.key === RESISTANCE_SUM_KEY) return 'split'
  const firstPart = state.rows.find(entry => RESISTANCE_PART_KEYS.has(entry.key) && !entry.hidden)
  return row === firstPart && state.rows.some(entry => entry.key === RESISTANCE_SUM_KEY && entry.hidden) ? 'merge' : null
}

export function splitResistances(state: ItemEditorState): ItemEditorState {
  const sum = state.rows.find(row => row.key === RESISTANCE_SUM_KEY)
  if (!sum) return state
  // A sum added by hand has no parts yet.
  const known = state.rows.filter(row => RESISTANCE_PART_KEYS.has(row.key))
  const parts = known.length ? known : RESISTANCE_PARTS.map(id => labelRow('total', id))
  return {
    ...state,
    rows: state.rows.flatMap((row) => {
      if (row === sum) return [{ ...sum, hidden: true }, ...parts.map(part => ({ ...part, hidden: false, selected: sum.selected }))]
      return known.includes(row) ? [] : [row]
    })
  }
}

export function mergeResistances(state: ItemEditorState): ItemEditorState {
  const selected = state.rows.some(row => RESISTANCE_PART_KEYS.has(row.key) && isActiveRow(row))
  return {
    ...state,
    rows: state.rows.map((row) => {
      if (row.key === RESISTANCE_SUM_KEY) return { ...row, hidden: false, selected }
      return RESISTANCE_PART_KEYS.has(row.key) ? { ...row, hidden: true } : row
    })
  }
}

/** Removes a row; the sum or the parts it stood for go with it once nothing of them is shown any more. */
export function removeRow(state: ItemEditorState, key: string): ItemEditorState {
  const isResistance = (row: ItemEditorRow) => row.key === RESISTANCE_SUM_KEY || RESISTANCE_PART_KEYS.has(row.key)
  const rows = state.rows.filter(row => row.key !== key)
  return { ...state, rows: rows.some(row => isResistance(row) && !row.hidden) ? rows : rows.filter(row => !isResistance(row)) }
}

export function emptyEditor(): ItemEditorState {
  return {
    name: '',
    baseType: '',
    category: '',
    rarity: 'any',
    corrupted: 'any',
    minMatches: 0,
    looseness: LOOSENESS_DEFAULT,
    rows: [],
    unmatched: []
  }
}

export function itemSummary({ itemClass, rarity, name, baseType }: ParsedItemText, source?: string): ItemEditorState['item'] {
  return { itemClass, rarity, name, baseType, source }
}

/** Ids a mod of the pasted item is searched with: weapons and values of the item itself have local mods. */
export function searchedStat(mod: MatchedMod, slot: ItemSlotKind): { local: boolean, ids: string[], origins: StatOrigins } {
  const local = ((isContained(mod.statText, slot) || slot === 'weapon') && mod.localIds.length > 0) || !mod.ids.length
  return local ? { local, ids: mod.localIds, origins: mod.localOrigins } : { local, ids: mod.ids, origins: mod.origins }
}

/** Without what adding decimals leaves behind (0.1 + 0.2). */
export const sumOf = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) * 1e6) / 1e6

/**
 * Text of several mods with the same stat: `+10 to Stun Threshold` and `+225 to Stun Threshold` are
 * `+235 to Stun Threshold`. `values` = the sums, one per number of `statText`.
 */
export function joinedText(texts: string[], statText: string, values: number[]): string {
  const listed = statText.replace(STAT_SCOPE_SUFFIX, '')
  const rolls = (listed.match(STAT_NUMBER) ?? []).map(isStatValue)
  const numbers = texts.map(text => text.match(STAT_NUMBER) ?? [])
  // Increased and reduced in one: only the wording of the list fits both.
  if (new Set(texts.map(text => text.replace(STAT_NUMBER, '#'))).size > 1 || numbers[0]!.length !== rolls.length) {
    const rest = [...values]
    return listed.replace(/#/g, sign => String(rest.shift() ?? sign))
  }
  let at = -1
  return texts[0]!.replace(STAT_NUMBER, (token) => {
    if (!rolls[++at]) return token
    const tokens = numbers.map(entry => entry[at]!)
    const sum = sumOf(tokens.map(Number))
    return `${sum >= 0 && tokens.some(entry => entry.startsWith('+')) ? '+' : ''}${sum}`
  })
}

/**
 * One row per stat: GGG Trade adds up the mods of an item that one filter finds, e.g. two times "to Stun Threshold",
 * also when one of them is desecrated or fractured. Mods without a value cannot be added up.
 */
function joinRepeatedStats(rows: ItemEditorRow[]): ItemEditorRow[] {
  const groups = new Map<string, ItemEditorRow[]>()
  for (const row of rows) {
    const key = row.value === undefined ? row.key : row.ids.join()
    groups.set(key, [...groups.get(key) ?? [], row])
  }
  return [...groups.values()].map((group) => {
    const first = group[0]!
    if (group.length === 1) return first
    const value = sumOf(group.map(row => row.value!))
    const upperBound = value < 0 && group.some(row => row.upperBound)
    return withValue({
      ...first,
      text: joinedText(group.map(row => row.text!), first.statText!, [value]),
      kind: group.every(row => row.kind === first.kind) ? first.kind : 'explicit',
      sources: group.map(row => row.text!),
      tier: undefined,
      decimals: Math.max(...group.map(row => row.decimals)),
      upperBound,
      min: undefined,
      max: undefined,
      ...(group.some(row => row.baseValue !== undefined) ? { baseValue: sumOf(group.map(row => row.baseValue ?? row.value!)) } : {})
    }, value, group.some(row => row.selected) && !upperBound)
  })
}

/** Search for items like the pasted one. */
export function editorFromItem(item: ParsedItemText, mods: ModMatchResult, source?: string): ItemEditorState {
  const slot = itemSlotKind(item.itemClass)
  const searchValues = item.rarity === 'rare' || item.rarity === 'magic'
  const rows: ItemEditorRow[] = []

  for (const property of PROPERTIES) {
    const value = item.properties[property.read]
    if (value === undefined || value <= 0) continue
    rows.push(withValue(labelRow('property', property.id), value, property.selected && searchValues))
  }

  const totals = new Map<ItemTotalId, { value: number, baseValue: number, sources: string[], kinds: Set<ItemModKind>, decimals: number, tier?: number }>()
  const single: ItemEditorRow[] = []
  const contained: ItemEditorRow[] = []
  mods.matched.forEach((mod, index) => {
    const isPart = isContained(mod.statText, slot)
    const entries = modTotals(mod, slot)
    if (entries.length) {
      for (const [id, share] of entries) {
        const total = totals.get(id) ?? { value: 0, baseValue: 0, sources: [], kinds: new Set<ItemModKind>(), decimals: 0 }
        total.value += mod.value! * share
        total.baseValue += (mod.baseValue ?? mod.value!) * share
        total.sources.push(mod.text)
        total.tier = mod.tier
        total.kinds.add(mod.kind)
        total.decimals = Math.max(total.decimals, mod.decimals)
        totals.set(id, total)
      }
      return
    }
    const { local, ids, origins } = searchedStat(mod, slot)
    const row: ItemEditorRow = {
      key: `mod.${index}`,
      group: 'mod',
      text: mod.text,
      statText: ids === mod.localIds ? `${mod.statText} (Local)` : mod.statText,
      kind: mod.kind,
      origin: (Object.keys(origins) as ItemModKind[]).find(kind => origins[kind] === ids),
      origins,
      ids,
      hasValue: mod.value !== undefined,
      decimals: mod.decimals,
      percent: false,
      upperBound: mod.inverted,
      fixed: false,
      sources: [],
      ...(mod.baseValue === undefined ? {} : { baseValue: mod.baseValue }),
      tier: mod.tier,
      local: local || isPart,
      contained: isPart,
      selected: false
    }
    const selected = searchValues && !isPart && !mod.inverted && !OPTIONAL_KINDS.has(mod.kind)
    ;(isPart ? contained : single).push(mod.value === undefined ? { ...row, selected } : withValue(row, mod.value, selected))
  })

  for (const id of TOTAL_ORDER) {
    const total = totals.get(id)
    if (!total || total.value <= 0) continue
    const row = { ...labelRow('total', id), decimals: total.decimals, sources: total.sources, sourceKinds: [...total.kinds], tier: total.tier, ...(total.baseValue === total.value ? {} : { baseValue: total.baseValue }) }
    rows.push({ ...withValue(row, total.value, searchValues && !OPTIONAL_TOTALS.has(id)), hidden: RESISTANCE_PART_KEYS.has(row.key) })
  }
  rows.push(...joinRepeatedStats(single), ...joinRepeatedStats(contained))

  const details: Record<ItemDetailId, number | undefined> = { ilvl: item.itemLevel, quality: item.quality, sockets: item.sockets }
  for (const id of DETAILS) {
    const value = details[id]
    if (value) rows.push(withValue(labelRow('item', id), value, id === 'ilvl' && item.rarity === 'normal'))
  }

  const unique = item.rarity === 'unique'
  const category = tradeCategoryOf(item.itemClass) ?? ''
  const byBaseType = unique || item.rarity === 'normal' || !category
  return {
    ...emptyEditor(),
    name: unique ? item.name ?? '' : '',
    baseType: byBaseType ? item.baseType ?? '' : '',
    category,
    rarity: item.rarity === 'other' ? 'any' : item.rarity === 'normal' || unique ? item.rarity : 'nonunique',
    rows,
    unmatched: mods.unmatched.map(mod => mod.text),
    item: itemSummary(item, source)
  }
}

/** A selected number of mods that no longer fits the selection means all of them. */
export function effectiveMinMatches(state: ItemEditorState): number {
  const count = state.rows.filter(row => isActiveRow(row) && isStatRow(row)).length
  return state.minMatches > 0 && state.minMatches < count ? state.minMatches : 0
}

/** GGG would answer a search without any condition with the whole market. */
export function canSearch(state: ItemEditorState): boolean {
  return Boolean(state.name.trim() || state.baseType.trim() || state.category || state.rows.some(row => isActiveRow(row) && isStatRow(row)))
}

/** What the state asks for, in the form shared with the tracked items. */
export function editorToTradeParams(state: ItemEditorState): TradeQueryParams {
  const name = state.name.trim() || undefined
  const params: TradeQueryParams = {
    baseType: state.baseType.trim() || undefined,
    ...(state.rarity === 'unique' ? { name } : { term: name }),
    category: state.category || undefined,
    rarity: state.rarity,
    corrupted: state.corrupted === 'any' ? undefined : state.corrupted === 'yes',
    minMatches: effectiveMinMatches(state) || undefined
  }
  const stats: TradeStatFilter[] = []
  const equipment: Partial<Record<TradeEquipmentFilter, TradeRange>> = {}
  for (const row of state.rows) {
    if (!isActiveRow(row)) continue
    const range = { min: rowLimit(row, 'min', state.looseness), max: rowLimit(row, 'max', state.looseness) }
    if (isStatRow(row)) stats.push({ ids: row.ids, text: row.group === 'total' ? TOTAL_TEXTS[row.label as ItemTotalId] : row.statText ?? row.text, ...range })
    else if (row.label === 'ilvl') Object.assign(params, { minItemLevel: range.min, maxItemLevel: range.max })
    else if (row.label === 'quality') Object.assign(params, { minQuality: range.min, maxQuality: range.max })
    else equipment[row.label === 'sockets' ? 'rune_sockets' : row.label as ItemPropertyId] = range
  }
  return { ...params, equipment, stats }
}

export function buildEditorQuery(state: ItemEditorState): Record<string, unknown> {
  return buildTradeSearchBody(editorToTradeParams(state)).query as Record<string, unknown>
}

export function editorTitle(state: ItemEditorState): string {
  return state.item?.name || state.name || state.baseType || state.item?.baseType || itemClassOf(state.category) || ''
}
