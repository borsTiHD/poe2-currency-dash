import { itemSlotKind, tradeCategoryOf, type ItemSlotKind } from './itemClasses'
import {
  effectiveMinMatches,
  isActiveRow,
  isStatRow,
  modTotals,
  PROPERTIES,
  rowLimit,
  searchedStat,
  totalsOf,
  type EditorRowLabel,
  type ItemEditorRow,
  type ItemEditorState,
  type ItemPropertyId,
  type ItemTotalId
} from './itemEditor'
import type { PastedItem } from './itemPreview'
import type { ParsedItemText } from './itemText'
import type { MatchedMod, StatOrigins } from './tradeStatMatch'

/** `unclear` = the item text does not say it for certain. Never taken for missing. */
export type ConditionStatus = 'met' | 'missed' | 'unclear'

/** One condition of a search next to what an item has. */
export interface ItemCondition {
  key: string
  status: ConditionStatus
  /** Translated name (`itemEditor.filters.<label>`) of everything but single mods. */
  label?: EditorRowLabel
  /** Text of a single mod, `#` = value. */
  text?: string
  percent: boolean
  /** What is wanted; both are missing when it only has to be there. */
  min?: number
  max?: number
  /** What the item has for certain; missing when it does not have it, or when nobody knows. */
  value?: number
  /** With parts that may not count: runes, mods of another kind, values that only affect the item. */
  otherValue?: number
  /** The item has the mod, which can be one without a value. */
  found: boolean
}

/** What a search asks for besides values and mods. */
export type ItemTrait = 'class' | 'baseType' | 'name' | 'rarity' | 'corrupted'
export interface TraitCheck { trait: ItemTrait, status: ConditionStatus }

export interface ItemCheck {
  /** Every searched value and mod; what is not selected in the search does not count. */
  conditions: ItemCondition[]
  met: number
  /** Searched traits the item does not have, or the text does not tell. */
  traits: TraitCheck[]
  /** How many of the totals and mods are enough, 0 = all. */
  minMatches: number
  /** Whether the search would find the item. */
  status: ConditionStatus
}

/** What an item has of something: `sure` counts in any case, `all` with everything that could count, too. */
interface Amount {
  sure: number
  all: number
  found: boolean
  /** Only something that may not count is there. */
  possible?: boolean
  /** The text does not say how much. */
  unknown: boolean
}

const NOTHING: Amount = { sure: 0, all: 0, found: false, unknown: false }
/** Without what adding decimals leaves behind (0.1 + 0.2). */
const exact = (value: number) => Math.round(value * 1e6) / 1e6
const amountOf = (sure: number, all = sure, found = true): Amount => ({ sure: exact(sure), all: exact(all), found, unknown: false })
const UNKNOWN: Amount = { ...NOTHING, unknown: true }

/** An item without these values has none of it; the other ones only exist on some weapons. */
const ZERO_WITHOUT = new Set<ItemPropertyId>(['ar', 'ev', 'es', 'ward', 'pdps', 'edps', 'block'])

function propertyAmount(item: ParsedItemText, label: EditorRowLabel): Amount {
  const property = PROPERTIES.find(({ id }) => id === label)
  if (!property) {
    if (label === 'quality') return amountOf(item.quality ?? 0)
    if (label === 'sockets') return amountOf(item.sockets)
    return item.itemLevel === undefined ? UNKNOWN : amountOf(item.itemLevel)
  }
  const value = item.properties[property.read]
  if (value !== undefined) return amountOf(value)
  return ZERO_WITHOUT.has(property.id) ? NOTHING : UNKNOWN
}

const ATTRIBUTES = ['strength', 'dexterity', 'intelligence'] as const

/** Sum like in the editor. Runes and mods of the item's own values are left out there, GGG may count them. */
function totalAmount({ item, mods }: PastedItem, slot: ItemSlotKind, id: ItemTotalId): Amount {
  let [sure, all, found] = [0, 0, false]
  const shares = (mod: MatchedMod) => totalsOf(mod.statText)
  const sumOf = (total: ItemTotalId) => mods.matched.reduce((sum, mod) => sum + (mod.value ?? 0) * (shares(mod)[total] ?? 0), 0)
  for (const mod of mods.matched) {
    const share = shares(mod)[id]
    if (!share || mod.value === undefined) continue
    all += mod.value * share
    if (!modTotals(mod, slot).some(([total]) => total === id)) continue
    found = true
    sure += mod.value * share
  }
  // Nobody knows how GGG adds up single attributes and "all attributes".
  const related = (ATTRIBUTES as readonly ItemTotalId[]).includes(id) ? sumOf('allAttributes') : id === 'allAttributes' ? Math.min(...ATTRIBUTES.map(sumOf)) : 0
  return item.unidentified ? UNKNOWN : amountOf(sure, all + related, found)
}

const hasId = (ids: string[] | undefined, wanted: string[]) => Boolean(ids?.some(id => wanted.includes(id)))
const hasOrigin = (origins: StatOrigins, wanted: string[]) => Object.values(origins).some(ids => hasId(ids, wanted))

/** GGG adds up all mods one condition finds. The same text as another kind of mod, e.g. from a rune, is no certain match. */
function modAmount({ item, mods }: PastedItem, slot: ItemSlotKind, { ids, min, max }: ItemEditorRow): Amount {
  let [sure, all] = [0, 0]
  const certain: MatchedMod[] = []
  const possible: MatchedMod[] = []
  for (const mod of mods.matched) {
    const searched = searchedStat(mod, slot)
    if (hasId(searched.ids, ids) || hasId(searched.origins[mod.kind], ids)) certain.push(mod)
    else if (hasOrigin(mod.origins, ids) || hasOrigin(mod.localOrigins, ids)) possible.push(mod)
  }
  for (const mod of certain) sure += mod.value ?? 0
  for (const mod of [...certain, ...possible]) all += mod.value ?? 0
  const isLimited = min !== undefined || max !== undefined
  const isUnreadable = isLimited && [...certain, ...possible].some(mod => mod.value === undefined)
  // A line nobody recognized could be the mod.
  const isHidden = !certain.length && !possible.length && mods.unmatched.length > 0
  if (item.unidentified || isUnreadable || isHidden) return { ...UNKNOWN, found: certain.length > 0 }
  if (certain.length) return amountOf(sure, all)
  return possible.length ? { ...amountOf(0, all, false), possible: true } : NOTHING
}

function judge(row: ItemEditorRow, amount: Amount, min: number | undefined, max: number | undefined): ConditionStatus {
  if (amount.unknown) return 'unclear'
  const isLimited = min !== undefined || max !== undefined
  // Values like armour are always there, mods have to be on the item.
  const fits = (value: number) => (min === undefined || value >= min) && (max === undefined || value <= max)
  const isThere = amount.found || !isStatRow(row)
  if (!isLimited) return isThere ? 'met' : amount.possible || amount.all ? 'unclear' : 'missed'
  const [sure, all] = [fits(amount.sure), fits(amount.all)]
  // "At most 10" without any of it: GGG only lists items that have the mod, but nothing is missing here.
  if (!isThere) return sure || all ? 'unclear' : 'missed'
  return sure === all ? sure ? 'met' : 'missed' : 'unclear'
}

/** Everything but values and mods; what fits is left out. */
function checkTraits(item: ParsedItemText, search: ItemEditorState): TraitCheck[] {
  const clean = (text = '') => text.trim().toLowerCase()
  const fits = (isMet: boolean): ConditionStatus => isMet ? 'met' : 'missed'
  const [baseType, name] = [clean(search.baseType), clean(search.name)]
  const ownClass = tradeCategoryOf(item.itemClass)
  const baseStatus = () => item.baseType ? fits(clean(item.baseType) === baseType) : clean(item.magicName).includes(baseType) ? 'met' : 'unclear'
  const nameStatus = () => {
    // Words of a free text can be anywhere in the name or the base type.
    const named = clean([item.name, item.magicName, item.baseType].filter(Boolean).join(' '))
    const isMet = search.rarity === 'unique' ? clean(item.name) === name : name.split(/\s+/).every(word => named.includes(word))
    return !isMet && item.unidentified ? 'unclear' : fits(isMet)
  }
  const checks: Array<[ItemTrait, ConditionStatus]> = [
    // GGG Trade only looks at the class without a base type.
    ['class', baseType || !search.category ? 'met' : ownClass ? fits(ownClass === search.category) : 'unclear'],
    ['baseType', baseType ? baseStatus() : 'met'],
    ['name', name ? nameStatus() : 'met'],
    ['rarity', search.rarity === 'any' ? 'met' : item.rarity === 'other' ? 'unclear' : fits(search.rarity === 'nonunique' ? item.rarity !== 'unique' : item.rarity === search.rarity)],
    ['corrupted', search.corrupted === 'any' ? 'met' : fits(item.corrupted === (search.corrupted === 'yes'))]
  ]
  return checks.flatMap(([trait, status]) => status === 'met' ? [] : [{ trait, status }])
}

/**
 * Checks an item against a search, condition by condition: the worn item against the wish next to it, or an offer.
 * It compares with what the item text says; where that leaves room for doubt, the condition is unclear.
 */
export function checkItem(pasted: PastedItem, search: ItemEditorState): ItemCheck {
  const slot = itemSlotKind(pasted.item.itemClass)
  const rows = search.rows.filter(isActiveRow)
  const conditions = rows.map((row): ItemCondition => {
    const [min, max] = [rowLimit(row, 'min', search.looseness), rowLimit(row, 'max', search.looseness)]
    const amount = row.group === 'mod' ? modAmount(pasted, slot, row) : row.group === 'total' ? totalAmount(pasted, slot, row.label as ItemTotalId) : propertyAmount(pasted.item, row.label!)
    const hasNumber = row.hasValue && !amount.unknown
    return {
      key: row.key,
      status: judge(row, amount, min, max),
      label: row.label,
      text: row.text,
      percent: row.percent,
      min,
      max,
      value: hasNumber && (amount.found || !isStatRow(row)) ? amount.sure : undefined,
      otherValue: hasNumber && amount.all !== amount.sure ? amount.all : undefined,
      found: amount.found
    }
  })
  // Mods of the search that cannot be read any more.
  const unread = search.unmatched.map((text, at): ItemCondition => ({ key: `unmatched.${at}`, status: 'unclear', text, percent: false, found: false }))

  const traits = checkTraits(pasted.item, search)
  const minMatches = effectiveMinMatches(search)
  const statusOf = (isStat: boolean) => conditions.filter((_, at) => isStatRow(rows[at]!) === isStat).map(({ status }) => status)
  const [values, stats] = [statusOf(false), statusOf(true)]
  const needed = minMatches || stats.length
  const count = (list: ConditionStatus[], status: ConditionStatus) => list.filter(entry => entry === status).length
  const isMissed = traits.some(({ status }) => status === 'missed') || values.includes('missed') || stats.length - count(stats, 'missed') < needed
  const isUnclear = traits.length > 0 || values.includes('unclear') || count(stats, 'met') < needed || unread.length > 0
  return {
    conditions: [...conditions, ...unread],
    met: count([...values, ...stats], 'met'),
    traits,
    minMatches,
    status: isMissed ? 'missed' : isUnclear ? 'unclear' : 'met'
  }
}
