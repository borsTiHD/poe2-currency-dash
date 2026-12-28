import { resolveTradeListingStatus } from '~~/shared/utils/tradeQuery'
import { itemSlotKind, tradeCategoryOf, type ItemSlotKind } from './itemClasses'
import type { ItemTextProperties, ParsedItemText } from './itemText'
import type { MatchedMod, ModMatchResult, UnmatchedMod } from './tradeStatMatch'

export const TRADE_LOOSENESS_DEFAULT = 80
export const TRADE_LOOSENESS_MIN = 50
export const TRADE_LOOSENESS_MAX = 110
export const TRADE_LOOSENESS_STEP = 5

export type ItemFilterGroup = 'property' | 'total' | 'mod' | 'item'
export type ItemPropertyId = 'ar' | 'ev' | 'es' | 'ward' | 'block' | 'spirit' | 'pdps' | 'edps' | 'crit' | 'aps' | 'reload_time'
export type ItemTotalId = 'life' | 'mana' | 'energyShield' | 'elementalResistance' | 'chaosResistance' | 'strength' | 'dexterity' | 'intelligence' | 'allAttributes' | 'movementSpeed'
export type ItemDetailId = 'ilvl' | 'quality' | 'sockets'

export interface ItemFilter {
  key: string
  group: ItemFilterGroup
  /** Translated name (`priceCheck.filters.<label>`) of everything but single mods. */
  label?: ItemPropertyId | ItemTotalId | ItemDetailId
  /** Item text of a single mod. */
  text?: string
  kind?: MatchedMod['kind']
  /** GGG stat ids of totals and mods. */
  ids: string[]
  value?: number
  decimals: number
  percent: boolean
  /** Lower is better, so the value becomes a maximum. */
  upperBound: boolean
  /** Not changed by the slider (item level, sockets). */
  fixed: boolean
  /** Mods summed up in this filter. */
  sources: string[]
  selected: boolean
}

export interface ItemSearchModel {
  item: ParsedItemText
  category?: string
  filters: ItemFilter[]
  /** Mods already contained in a property of the item, e.g. local armour. */
  contained: string[]
  /** Mods without a GGG stat. */
  unmatched: UnmatchedMod[]
}

export type ItemSearchScope = 'base' | 'category'
export type CorruptedFilter = 'any' | 'no' | 'yes'

export interface ItemSearchOptions {
  scope: ItemSearchScope
  corrupted: CorruptedFilter
  /** Limits per filter key; filters without an entry are left out. */
  limits: Record<string, number | undefined>
  selected: ReadonlySet<string>
  /** How many of the selected totals and mods a listing needs; undefined = all. */
  minMatches?: number
}

const TOTAL_STATS: Record<ItemTotalId, string> = {
  life: 'pseudo.pseudo_total_life',
  mana: 'pseudo.pseudo_total_mana',
  energyShield: 'pseudo.pseudo_total_energy_shield',
  elementalResistance: 'pseudo.pseudo_total_elemental_resistance',
  chaosResistance: 'pseudo.pseudo_total_chaos_resistance',
  strength: 'pseudo.pseudo_total_strength',
  dexterity: 'pseudo.pseudo_total_dexterity',
  intelligence: 'pseudo.pseudo_total_intelligence',
  allAttributes: 'pseudo.pseudo_total_all_attributes',
  movementSpeed: 'pseudo.pseudo_increased_movement_speed'
}
const TOTAL_ORDER = Object.keys(TOTAL_STATS) as ItemTotalId[]
const PERCENT_TOTALS = new Set<ItemTotalId>(['elementalResistance', 'chaosResistance', 'movementSpeed'])
/** Rarely decide a price on their own. */
const OPTIONAL_TOTALS = new Set<ItemTotalId>(['mana', 'strength', 'dexterity', 'intelligence', 'allAttributes'])

const PROPERTIES: Array<{ id: ItemPropertyId, read: keyof ItemTextProperties, decimals: number, percent?: boolean, selected: boolean, upperBound?: boolean }> = [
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
const OPTIONAL_KINDS = new Set<MatchedMod['kind']>(['rune', 'implicit', 'enchant', 'skill'])

const DEFENCE = '(?:armour|evasion(?: rating)?|(?:maximum )?energy shield|(?:maximum )?runic ward|block chance)'
const ARMOUR_LOCAL = new RegExp(`^#%? (?:to|increased) ${DEFENCE}(?:(?:, | and |, and )${DEFENCE})*$`, 'i')
const WEAPON_LOCAL = /^(?:adds # to # (?:physical|fire|cold|lightning) damage|#% increased (?:physical damage|attack speed|critical hit chance)|#% to critical hit chance)$/i

/** Whether the item's own values (armour, damage per second) already include the mod. */
function isContained(statText: string, slot: ItemSlotKind): boolean {
  if (slot === 'armour') return ARMOUR_LOCAL.test(statText)
  return slot === 'weapon' && WEAPON_LOCAL.test(statText)
}

/** Share of a mod in the totals, e.g. fire and cold resistance counts twice as elemental resistance. */
export function totalsOf(statText: string): Partial<Record<ItemTotalId, number>> {
  const text = statText.toLowerCase()
  if (text === '# to maximum life') return { life: 1 }
  if (text === '# to maximum mana') return { mana: 1 }
  if (text === '# to maximum energy shield') return { energyShield: 1 }
  if (text === '#% increased movement speed') return { movementSpeed: 1 }
  if (text === '#% to all elemental resistances') return { elementalResistance: 3 }
  if (text === '# to all attributes') return { allAttributes: 1 }
  const resistance = text.match(/^#% to ((?:fire|cold|lightning|chaos)(?: and (?:fire|cold|lightning|chaos))?) resistances?$/)
  if (resistance) {
    const parts = resistance[1]!.split(' and ')
    const chaos = parts.filter(part => part === 'chaos').length
    const elemental = parts.length - chaos
    return { ...(elemental ? { elementalResistance: elemental } : {}), ...(chaos ? { chaosResistance: chaos } : {}) }
  }
  const attributes = text.match(/^# to ((?:strength|dexterity|intelligence)(?: and (?:strength|dexterity|intelligence))?)$/)
  if (attributes) return Object.fromEntries(attributes[1]!.split(' and ').map(id => [id, 1]))
  return {}
}

export function buildItemSearch(item: ParsedItemText, mods: ModMatchResult): ItemSearchModel {
  const slot = itemSlotKind(item.itemClass)
  const searchValues = item.rarity === 'rare' || item.rarity === 'magic'
  const filters: ItemFilter[] = []
  const contained: string[] = []

  for (const property of PROPERTIES) {
    const value = item.properties[property.read]
    if (value === undefined || value <= 0) continue
    filters.push({
      key: `property.${property.id}`,
      group: 'property',
      label: property.id,
      ids: [],
      value,
      decimals: property.decimals,
      percent: property.percent ?? false,
      upperBound: property.upperBound ?? false,
      fixed: false,
      sources: [],
      selected: property.selected && searchValues
    })
  }

  const totals = new Map<ItemTotalId, { value: number, sources: string[], decimals: number }>()
  const single: ItemFilter[] = []
  mods.matched.forEach((mod, index) => {
    // Runes can be exchanged by the buyer, so they are neither summed up nor selected.
    const replaceable = mod.kind === 'rune'
    if (isContained(mod.statText, slot)) {
      contained.push(mod.text)
      return
    }
    const shares = replaceable || mod.value === undefined ? {} : totalsOf(mod.statText)
    const entries = Object.entries(shares) as Array<[ItemTotalId, number]>
    if (entries.length) {
      for (const [id, share] of entries) {
        const total = totals.get(id) ?? { value: 0, sources: [], decimals: 0 }
        total.value += mod.value! * share
        total.sources.push(mod.text)
        total.decimals = Math.max(total.decimals, mod.decimals)
        totals.set(id, total)
      }
      return
    }
    // Local defences are part of the item's values, so only weapons are left with local variants here.
    const ids = (slot === 'weapon' && mod.localIds.length) || !mod.ids.length ? mod.localIds : mod.ids
    single.push({
      key: `mod.${index}`,
      group: 'mod',
      text: mod.text,
      kind: mod.kind,
      ids,
      value: mod.value,
      decimals: mod.decimals,
      percent: false,
      upperBound: mod.inverted,
      fixed: false,
      sources: [],
      selected: searchValues && !mod.inverted && !OPTIONAL_KINDS.has(mod.kind)
    })
  })

  for (const id of TOTAL_ORDER) {
    const total = totals.get(id)
    if (!total || total.value <= 0) continue
    filters.push({
      key: `total.${id}`,
      group: 'total',
      label: id,
      ids: [TOTAL_STATS[id]],
      value: total.value,
      decimals: total.decimals,
      percent: PERCENT_TOTALS.has(id),
      upperBound: false,
      fixed: false,
      sources: total.sources,
      selected: searchValues && !OPTIONAL_TOTALS.has(id)
    })
  }
  filters.push(...single)

  const details: Array<[ItemDetailId, number | undefined, boolean]> = [
    ['ilvl', item.itemLevel, item.rarity === 'normal'],
    ['quality', item.quality, false],
    ['sockets', item.sockets || undefined, false]
  ]
  for (const [id, value, selected] of details) {
    if (value === undefined || value <= 0) continue
    filters.push({ key: `item.${id}`, group: 'item', label: id, ids: [], value, decimals: 0, percent: id === 'quality', upperBound: false, fixed: true, sources: [], selected })
  }

  return { item, category: tradeCategoryOf(item.itemClass), filters, contained, unmatched: mods.unmatched }
}

/** Limit of a filter at the given slider position; never loosened to nothing (`+1 to Level` stays 1). */
export function filterLimit(filter: ItemFilter, looseness: number): number | undefined {
  if (filter.value === undefined) return undefined
  if (filter.fixed) return filter.value
  const factor = looseness / 100
  const step = 10 ** filter.decimals
  // 1e-9: 1.4 * 100 is 139.99999999999997
  if (filter.upperBound) {
    const loosened = filter.value < 0 ? filter.value * factor : filter.value / factor
    return Math.ceil(loosened * step - 1e-9) / step
  }
  const limit = Math.floor(filter.value * factor * step + 1e-9) / step
  return filter.value >= 1 / step ? Math.max(1 / step, limit) : limit
}

export function isStatFilter(filter: ItemFilter): boolean {
  return filter.group === 'total' || filter.group === 'mod'
}

export function canSearch(model: ItemSearchModel, scope: ItemSearchScope): boolean {
  return Boolean(scope === 'base' ? model.item.baseType : model.category)
}

/** GGG Trade query of the selected filters. */
export function buildItemTradeQuery(model: ItemSearchModel, options: ItemSearchOptions): Record<string, unknown> {
  const { item } = model
  const unique = item.rarity === 'unique' && Boolean(item.name)
  const chosen = model.filters.filter(filter => options.selected.has(filter.key))
  const range = (filter: ItemFilter): Record<string, number> | undefined => {
    const limit = options.limits[filter.key]
    return limit === undefined ? undefined : filter.upperBound ? { max: limit } : { min: limit }
  }

  const typeFilters: Record<string, unknown> = {}
  if (item.rarity === 'normal' || item.rarity === 'unique') typeFilters.rarity = { option: item.rarity }
  else if (item.rarity !== 'other') typeFilters.rarity = { option: 'nonunique' }
  const equipment: Record<string, unknown> = {}
  const stats: Array<{ ids: string[], value?: Record<string, number> }> = []
  for (const filter of chosen) {
    const value = range(filter)
    if (isStatFilter(filter)) stats.push({ ids: filter.ids, value })
    else if (!value) continue
    else if (filter.label === 'ilvl' || filter.label === 'quality') typeFilters[filter.label] = value
    else equipment[filter.label === 'sockets' ? 'rune_sockets' : filter.label!] = value
  }

  const query: Record<string, unknown> = { status: { option: resolveTradeListingStatus({}) } }
  if (unique) query.name = item.name
  if (item.baseType && (unique || options.scope === 'base')) query.type = item.baseType
  else if (model.category) typeFilters.category = { option: model.category }

  const filters: Record<string, unknown> = {}
  if (Object.keys(typeFilters).length) filters.type_filters = { filters: typeFilters }
  if (Object.keys(equipment).length) filters.equipment_filters = { filters: equipment }
  if (options.corrupted !== 'any') {
    filters.misc_filters = { filters: { corrupted: { option: options.corrupted === 'yes' ? 'true' : 'false' } } }
  }
  if (Object.keys(filters).length) query.filters = filters

  const entry = (id: string, value?: Record<string, number>) => ({ id, ...(value ? { value } : {}) })
  const partial = options.minMatches !== undefined && options.minMatches < stats.length
  if (partial) {
    query.stats = [{
      type: 'count',
      value: { min: options.minMatches },
      filters: stats.flatMap(stat => stat.ids.map(id => entry(id, stat.value)))
    }]
  } else if (stats.length) {
    const groups: Array<Record<string, unknown>> = []
    const required = stats.filter(stat => stat.ids.length === 1).map(stat => entry(stat.ids[0]!, stat.value))
    if (required.length) groups.push({ type: 'and', filters: required })
    for (const stat of stats.filter(stat => stat.ids.length > 1)) {
      groups.push({ type: 'count', value: { min: 1 }, filters: stat.ids.map(id => entry(id, stat.value)) })
    }
    query.stats = groups
  }
  return query
}
