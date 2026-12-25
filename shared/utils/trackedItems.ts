import type { TrackedItemErrors, TrackedItemField, TrackedItemProfile, TradeItemRarity } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'

export const TRADE_ITEM_RARITIES: readonly TradeItemRarity[] = ['normal', 'magic', 'rare', 'unique', 'any']
export const MAX_TRACKED_ITEM_ID_LENGTH = 80
export const MAX_TRACKED_ITEM_TEXT_LENGTH = 120
/** Highest item level and quality the form and the admin API accept. */
export const MAX_TRACKED_ITEM_NUMBER = 100

const ID_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/

/** Every field except the id, which never changes after an item was created. */
const EDITABLE_FIELDS = [
  'label', 'baseType', 'name', 'rarity', 'minItemLevel', 'maxItemLevel', 'minQuality', 'corrupted', 'instantBuyout', 'onlineOnly', 'enabled'
] as const satisfies ReadonlyArray<Exclude<TrackedItemField, 'id'>>

/** Fields that decide which listings are searched; a change mixes different items in one price history. */
const SEARCH_FIELDS = EDITABLE_FIELDS.filter(field => field !== 'label' && field !== 'enabled')

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function defaultTrackedItemRarity(name: string | undefined): TradeItemRarity {
  return name ? 'unique' : 'normal'
}

function trimmedText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function flooredNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : undefined
}

/** Tolerant reading of an entry of `tracked-items.json`: unusable values fall back to their default, null = unusable entry. */
export function readTrackedItemProfile(raw: unknown): TrackedItemProfile | null {
  if (!isRecord(raw)) return null
  const id = trimmedText(raw.id)
  const baseType = trimmedText(raw.baseType)
  const name = trimmedText(raw.name)
  if (!id || (!baseType && !name)) return null
  return {
    id,
    label: trimmedText(raw.label),
    baseType,
    name,
    rarity: TRADE_ITEM_RARITIES.find(rarity => rarity === raw.rarity) ?? defaultTrackedItemRarity(name),
    minItemLevel: flooredNumber(raw.minItemLevel),
    maxItemLevel: flooredNumber(raw.maxItemLevel),
    minQuality: flooredNumber(raw.minQuality),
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
  const errors: TrackedItemErrors = {}

  const text = (field: 'id' | 'label' | 'baseType' | 'name', maxLength: number): string | undefined => {
    const value = raw[field]
    if (value === undefined || value === null) return undefined
    if (typeof value !== 'string' || /\p{Cc}/u.test(value)) {
      errors[field] = 'invalid'
      return undefined
    }
    if (value.trim().length > maxLength) errors[field] = 'tooLong'
    return value.trim() || undefined
  }
  const number = (field: 'minItemLevel' | 'maxItemLevel' | 'minQuality'): number | undefined => {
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
  else if (!errors.id && !ID_PATTERN.test(id)) errors.id = 'idFormat'
  // Snapshots store the reference currencies next to the tracked items under these ids.
  else if (!errors.id && (TYPICAL_CURRENCY_IDS as readonly string[]).includes(id)) errors.id = 'reserved'

  const baseType = text('baseType', MAX_TRACKED_ITEM_TEXT_LENGTH)
  const name = text('name', MAX_TRACKED_ITEM_TEXT_LENGTH)
  if (!baseType && !name && !errors.baseType && !errors.name) errors.baseType = 'required'

  const rarity = raw.rarity === undefined || raw.rarity === null
    ? defaultTrackedItemRarity(name)
    : TRADE_ITEM_RARITIES.find(entry => entry === raw.rarity)
  if (!rarity) errors.rarity = 'invalid'

  const minItemLevel = number('minItemLevel')
  const maxItemLevel = number('maxItemLevel')
  if (minItemLevel !== undefined && maxItemLevel !== undefined && maxItemLevel < minItemLevel) errors.maxItemLevel = 'belowMin'

  return {
    profile: {
      id: id ?? '',
      label: text('label', MAX_TRACKED_ITEM_TEXT_LENGTH),
      baseType,
      name,
      rarity,
      minItemLevel,
      maxItemLevel,
      minQuality: number('minQuality'),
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
    if (current && current[field] === next[field]) continue
    if (next[field] === undefined) entry.delete(field)
    else entry.set(field, next[field])
  }
  return Object.fromEntries(entry)
}

export function changesTrackedItemSearch(before: TrackedItemProfile, after: TrackedItemProfile): boolean {
  return SEARCH_FIELDS.some(field => before[field] !== after[field])
}

function slug(value: string): string {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** Id like `heavy-belt-normal-ilvl82` from the search fields, with a number when it is already taken. */
export function suggestTrackedItemId(profile: Omit<TrackedItemProfile, 'id'>, taken: readonly string[]): string {
  const base = slug(profile.name ?? profile.baseType ?? '')
  if (!base) return ''
  const suffix = [
    profile.rarity ?? defaultTrackedItemRarity(profile.name),
    profile.minItemLevel ? `ilvl${profile.minItemLevel}` : '',
    profile.maxItemLevel !== undefined ? `max${profile.maxItemLevel}` : '',
    profile.minQuality ? `q${profile.minQuality}` : '',
    profile.corrupted ? 'corrupted' : ''
  ].filter(Boolean).join('-')
  // Leaves room for the suffix and a number.
  const start = base.slice(0, MAX_TRACKED_ITEM_ID_LENGTH - suffix.length - 5).replace(/-+$/, '')
  const id = `${start}-${suffix}`
  if (!taken.includes(id)) return id
  let number = 2
  while (taken.includes(`${id}-${number}`)) number++
  return `${id}-${number}`
}
