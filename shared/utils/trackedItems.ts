import type { TrackedItemErrors, TrackedItemField, TrackedItemProfile, TradeItemRarity } from '~~/shared/types/poe'
import { MAX_CONFIG_ID_LENGTH, isConfigEntryId, suggestConfigEntryId } from '~~/shared/utils/configEntryId'
import { buildTradeSearchBody, isTradeStatId, MAX_TRADE_STATS, TRADE_EQUIPMENT_FILTERS, type TradeQueryParams, type TradeRange, type TradeStatFilter } from '~~/shared/utils/tradeQuery'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'

export const TRADE_ITEM_RARITIES: readonly TradeItemRarity[] = ['normal', 'magic', 'rare', 'unique', 'nonunique', 'any']
export const MAX_TRACKED_ITEM_ID_LENGTH = MAX_CONFIG_ID_LENGTH
export const MAX_TRACKED_ITEM_TEXT_LENGTH = 120
/** Highest item level and quality the form and the admin API accept. */
export const MAX_TRACKED_ITEM_NUMBER = 100
/** The longest wording of GGG's list has about 200 characters. */
const MAX_STAT_TEXT_LENGTH = 400
const MAX_STAT_IDS = 10
const MAX_LIMIT = 1_000_000
const CATEGORY = /^[a-z]+(?:\.[a-z]+)?$/

/** Every field except the id, which never changes after an item was created. */
const EDITABLE_FIELDS = [
  'label', 'baseType', 'name', 'term', 'category', 'rarity', 'minItemLevel', 'maxItemLevel', 'minQuality', 'maxQuality', 'corrupted',
  'equipment', 'stats', 'minMatches', 'instantBuyout', 'onlineOnly', 'enabled'
] as const satisfies ReadonlyArray<Exclude<TrackedItemField, 'id'>>

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Normal items have no modifiers, so a search for them means the other ones. */
export function defaultTrackedItemRarity({ name, stats }: Pick<TradeQueryParams, 'name' | 'stats'>): TradeItemRarity {
  if (name) return 'unique'
  return stats?.length ? 'nonunique' : 'normal'
}

export function trackedItemLabel({ id, label, name, term, baseType }: TrackedItemProfile): string {
  const itemName = name ?? term
  return label?.trim() || (itemName && baseType ? `${itemName} (${baseType})` : itemName ?? baseType ?? id)
}

function trimmedText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function flooredNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : undefined
}

function readRange(raw: unknown): { range: TradeRange, error?: 'invalid' | 'belowMin' } {
  if (!isRecord(raw)) return { range: {}, error: 'invalid' }
  const range: TradeRange = {}
  for (const side of ['min', 'max'] as const) {
    const value = raw[side]
    if (value === undefined || value === null) continue
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > MAX_LIMIT) return { range: {}, error: 'invalid' }
    range[side] = value
  }
  return { range, error: range.min !== undefined && range.max !== undefined && range.max < range.min ? 'belowMin' : undefined }
}

/** Item class, values and modifiers. They are never repaired: a search without one of them would find other items. */
function readFilters(raw: Record<string, unknown>): { filters: Pick<TrackedItemProfile, 'category' | 'equipment' | 'stats' | 'minMatches'>, errors: TrackedItemErrors } {
  const errors: TrackedItemErrors = {}
  const isSet = (value: unknown) => value !== undefined && value !== null

  let category: string | undefined
  if (isSet(raw.category) && raw.category !== '') {
    if (typeof raw.category === 'string' && raw.category.length <= 40 && CATEGORY.test(raw.category)) category = raw.category
    else errors.category = 'invalid'
  }

  const equipment: NonNullable<TradeQueryParams['equipment']> = {}
  if (isSet(raw.equipment)) {
    const values = isRecord(raw.equipment) ? raw.equipment : null
    if (!values || Object.keys(values).some(key => !(TRADE_EQUIPMENT_FILTERS as readonly string[]).includes(key))) errors.equipment = 'invalid'
    for (const id of TRADE_EQUIPMENT_FILTERS) {
      if (!values || !isSet(values[id])) continue
      const { range, error } = readRange(values[id])
      if (error) errors.equipment ??= error
      if (Object.keys(range).length) equipment[id] = range
    }
  }

  const stats: TradeStatFilter[] = []
  if (isSet(raw.stats)) {
    if (!Array.isArray(raw.stats)) errors.stats = 'invalid'
    else if (raw.stats.length > MAX_TRADE_STATS) errors.stats = 'limit'
    else {
      for (const entry of raw.stats as unknown[]) {
        const { range, error } = readRange(entry)
        const { ids, text } = isRecord(entry) ? entry : {}
        const validIds = Array.isArray(ids) && ids.length > 0 && ids.length <= MAX_STAT_IDS
          && ids.every((id): id is string => typeof id === 'string' && id.length <= 100 && isTradeStatId(id))
        const validText = !isSet(text) || (typeof text === 'string' && text.length <= MAX_STAT_TEXT_LENGTH)
        if (error || !validIds || !validText) errors.stats ??= error ?? 'invalid'
        else stats.push({ ids: ids as string[], ...(text ? { text: text as string } : {}), ...range })
      }
    }
  }

  const { minMatches } = raw
  const validCount = typeof minMatches === 'number' && Number.isInteger(minMatches) && minMatches >= 0
  if (isSet(minMatches) && !validCount) errors.minMatches = 'invalid'

  return {
    filters: {
      category,
      equipment: Object.keys(equipment).length ? equipment : undefined,
      stats: stats.length ? stats : undefined,
      // As many as there are, or none, means all of them.
      minMatches: validCount && minMatches > 0 && minMatches < stats.length ? minMatches : undefined
    },
    errors
  }
}

/** Tolerant reading of an entry of `tracked-items.json`: unusable values fall back to their default, null = unusable entry. */
export function readTrackedItemProfile(raw: unknown): TrackedItemProfile | null {
  if (!isRecord(raw)) return null
  const id = trimmedText(raw.id)
  const baseType = trimmedText(raw.baseType)
  const name = trimmedText(raw.name)
  const term = trimmedText(raw.term)
  const { filters, errors } = readFilters(raw)
  if (!id || (!baseType && !name && !term && !filters.category) || Object.keys(errors).length) return null
  return {
    id,
    label: trimmedText(raw.label),
    baseType,
    name,
    term,
    ...filters,
    rarity: TRADE_ITEM_RARITIES.find(rarity => rarity === raw.rarity) ?? defaultTrackedItemRarity({ name, stats: filters.stats }),
    minItemLevel: flooredNumber(raw.minItemLevel),
    maxItemLevel: flooredNumber(raw.maxItemLevel),
    minQuality: flooredNumber(raw.minQuality),
    maxQuality: flooredNumber(raw.maxQuality),
    corrupted: typeof raw.corrupted === 'boolean' ? raw.corrupted : undefined,
    instantBuyout: typeof raw.instantBuyout === 'boolean' ? raw.instantBuyout : true,
    onlineOnly: typeof raw.onlineOnly === 'boolean' ? raw.onlineOnly : true,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true
  }
}

export type TrackedItemEntry
  = | { index: number, status: 'ok', profile: TrackedItemProfile }
    | { index: number, status: 'duplicate', profile: TrackedItemProfile }
    | { index: number, status: 'invalid', id: string | null, label: string | null }

/** Entries in file order; the first usable entry of an id counts, later ones are duplicates. */
export function classifyTrackedItems(list: readonly unknown[]): TrackedItemEntry[] {
  const seen = new Set<string>()
  return list.map((raw, index) => {
    const profile = readTrackedItemProfile(raw)
    if (!profile) {
      const record = isRecord(raw) ? raw : {}
      return { index, status: 'invalid', id: trimmedText(record.id) ?? null, label: trimmedText(record.label) ?? null }
    }
    if (seen.has(profile.id)) return { index, status: 'duplicate', profile }
    seen.add(profile.id)
    return { index, status: 'ok', profile }
  })
}

/** Strict check of an item from the admin area. `profile` is only complete without errors; unknown fields are dropped. */
export function validateTrackedItem(input: unknown): { profile: TrackedItemProfile, errors: TrackedItemErrors } {
  const raw = isRecord(input) ? input : {}
  const { filters, errors } = readFilters(raw)

  const text = (field: 'id' | 'label' | 'baseType' | 'name' | 'term', maxLength: number): string | undefined => {
    const value = raw[field]
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'string' || /\p{Cc}/u.test(value)) {
      errors[field] = 'invalid'
      return undefined
    }
    if (value.trim().length > maxLength) errors[field] = 'tooLong'
    return value.trim() || undefined
  }
  const number = (field: 'minItemLevel' | 'maxItemLevel' | 'minQuality' | 'maxQuality'): number | undefined => {
    const value = raw[field]
    if (value === undefined || value === null) return undefined
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_TRACKED_ITEM_NUMBER) return value
    errors[field] = 'range'
    return undefined
  }
  const flag = (field: 'corrupted' | 'instantBuyout' | 'onlineOnly' | 'enabled'): boolean | undefined => {
    const value = raw[field]
    if (value === undefined || value === null || typeof value === 'boolean') return value ?? undefined
    errors[field] = 'invalid'
    return undefined
  }

  const id = text('id', MAX_TRACKED_ITEM_ID_LENGTH)
  if (!id) errors.id ??= 'required'
  else if (!errors.id && !isConfigEntryId(id)) errors.id = 'idFormat'
  // Snapshots store the reference currencies next to the tracked items under these ids.
  else if (!errors.id && (TYPICAL_CURRENCY_IDS as readonly string[]).includes(id)) errors.id = 'reserved'

  const baseType = text('baseType', MAX_TRACKED_ITEM_TEXT_LENGTH)
  const name = text('name', MAX_TRACKED_ITEM_TEXT_LENGTH)
  const term = text('term', MAX_TRACKED_ITEM_TEXT_LENGTH)
  if (!baseType && !name && !term && !filters.category && !errors.baseType && !errors.name && !errors.term && !errors.category) errors.baseType = 'required'

  const rarity = raw.rarity === undefined || raw.rarity === null
    ? defaultTrackedItemRarity({ name, stats: filters.stats })
    : TRADE_ITEM_RARITIES.find(entry => entry === raw.rarity)
  if (!rarity) errors.rarity = 'invalid'

  const minItemLevel = number('minItemLevel')
  const maxItemLevel = number('maxItemLevel')
  if (minItemLevel !== undefined && maxItemLevel !== undefined && maxItemLevel < minItemLevel) errors.maxItemLevel = 'belowMin'
  const minQuality = number('minQuality')
  const maxQuality = number('maxQuality')
  if (minQuality !== undefined && maxQuality !== undefined && maxQuality < minQuality) errors.maxQuality = 'belowMin'

  return {
    profile: {
      id: id ?? '',
      label: text('label', MAX_TRACKED_ITEM_TEXT_LENGTH),
      baseType,
      name,
      term,
      ...filters,
      rarity,
      minItemLevel,
      maxItemLevel,
      minQuality,
      maxQuality,
      corrupted: flag('corrupted'),
      instantBuyout: flag('instantBuyout') ?? true,
      onlineOnly: flag('onlineOnly') ?? true,
      enabled: flag('enabled') ?? true
    },
    errors
  }
}

/** File entry with the changed fields only: unknown fields and values that mean the same stay as they were written. */
export function mergeTrackedItemEntry(raw: unknown, next: TrackedItemProfile): Record<string, unknown> {
  const entry = new Map(Object.entries(isRecord(raw) ? raw : { id: next.id }))
  const current = readTrackedItemProfile(raw)
  for (const field of EDITABLE_FIELDS) {
    if (current && JSON.stringify(current[field]) === JSON.stringify(next[field])) continue
    if (next[field] === undefined) entry.delete(field)
    else entry.set(field, next[field])
  }
  return Object.fromEntries(entry)
}

/** Whether other listings are searched, which mixes different items in one price history. */
export function changesTrackedItemSearch(before: TrackedItemProfile, after: TrackedItemProfile): boolean {
  return JSON.stringify(buildTradeSearchBody(before)) !== JSON.stringify(buildTradeSearchBody(after))
}

/** Id like `heavy-belt-normal-ilvl82` from the search fields, with a number when it is already taken. */
export function suggestTrackedItemId(profile: Omit<TrackedItemProfile, 'id'>, taken: readonly string[]): string {
  const suffix = [
    profile.rarity ?? defaultTrackedItemRarity(profile),
    profile.minItemLevel ? `ilvl${profile.minItemLevel}` : '',
    profile.maxItemLevel !== undefined ? `max${profile.maxItemLevel}` : '',
    profile.minQuality ? `q${profile.minQuality}` : '',
    profile.corrupted ? 'corrupted' : '',
    profile.stats?.length ? 'mods' : ''
  ].filter(Boolean).join('-')
  return suggestConfigEntryId(profile.name ?? profile.term ?? profile.baseType ?? profile.label ?? profile.category ?? '', suffix, taken)
}
