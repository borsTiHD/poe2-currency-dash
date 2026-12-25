import type { ExchangeType } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE, isUniqueItemType } from '~~/shared/types/constants'
import gggItemData from '~~/shared/data/gggItems.json'
import { GGG_REFERENCE_ITEM_IDS, GGG_RETIRED_ITEM_IDS, normalizeGggItemName, type GggItemMap } from '~~/shared/utils/gggItems'
import { TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { readLeagueCatalog, type LeagueCatalogEntry } from '~~/server/utils/itemCatalog'

const CATALOG_TTL_MS = 10 * 60_000
const MAX_CATALOG_LEAGUES = 20

const itemMap = gggItemData as GggItemMap
const typicalByMetadataId = new Map<string, TypicalCurrencyId>(
  (Object.entries(GGG_REFERENCE_ITEM_IDS) as Array<[TypicalCurrencyId, string]>).map(([id, metadataId]) => [metadataId, id])
)

let metadataIdByName: Map<string, string | null> | null = null

/** Normalized item name -> metadata id; `null` marks names shared by several exchange items. */
function nameIndex(): Map<string, string | null> {
  if (metadataIdByName) return metadataIdByName
  const index = new Map<string, string | null>()
  for (const [metadataId, entry] of Object.entries(itemMap.items)) {
    if (GGG_RETIRED_ITEM_IDS.has(metadataId)) continue
    const key = normalizeGggItemName(entry.name)
    if (!key) continue
    index.set(key, index.has(key) ? null : metadataId)
  }
  metadataIdByName = index
  return index
}

/** Exchange indexes of Divine, Exalted and Chaos Orb that are known to this database. */
export function gggReferenceIndexes(indexes: ReadonlyMap<string, number>): Set<number> {
  return new Set([...typicalByMetadataId.keys()].map(id => indexes.get(id)).filter((idx): idx is number => idx !== undefined))
}

export function gggItemName(metadataId: string): string | null {
  return itemMap.items[metadataId]?.name ?? null
}

/** GGG exchange item of a provider line: typical currencies by id, everything else by its unique name. */
export function gggMetadataIdForLine(line: { id: string, name?: string | null }): string | null {
  const typical = (GGG_REFERENCE_ITEM_IDS as Record<string, string>)[line.id]
  if (typical) return typical
  if (!line.name) return null
  return nameIndex().get(normalizeGggItemName(line.name)) ?? null
}

/** GGG exchange item of a cataloged line; ids of the typical currencies only count in their own category. */
export function gggMetadataIdForCatalogEntry(type: ExchangeType, entry: { id: string, name: string }): string | null {
  return gggMetadataIdForLine(type === 'Currency' ? entry : { id: '', name: entry.name })
}

interface CatalogCacheEntry {
  at: number
  byKey: Map<string, LeagueCatalogEntry>
  byName: Map<string, LeagueCatalogEntry>
}

const catalogCache = new Map<string, CatalogCacheEntry>()

async function leagueCatalog(league: string, now: number): Promise<CatalogCacheEntry> {
  const cached = catalogCache.get(league)
  if (cached && now - cached.at < CATALOG_TTL_MS) return cached
  const entries = await readLeagueCatalog(league)
  const byKey = new Map<string, LeagueCatalogEntry>()
  const byName = new Map<string, LeagueCatalogEntry>()
  for (const entry of entries) {
    byKey.set(`${entry.type}:${entry.id}`, entry)
    const name = normalizeGggItemName(entry.name)
    if (name && !byName.has(name)) byName.set(name, entry)
  }
  const fresh = { at: now, byKey, byName }
  catalogCache.delete(league)
  catalogCache.set(league, fresh)
  while (catalogCache.size > MAX_CATALOG_LEAGUES) catalogCache.delete(catalogCache.keys().next().value as string)
  return fresh
}

/** Every cataloged provider line of a league that has a GGG exchange item (uniques and tracked items excluded). */
export async function readGggCatalogMatches(league: string, now = Date.now()): Promise<Array<{ type: ExchangeType, id: string, metadataId: string }>> {
  const out: Array<{ type: ExchangeType, id: string, metadataId: string }> = []
  for (const entry of (await leagueCatalog(league, now)).byKey.values()) {
    if (entry.type === TRACKED_ITEMS_TYPE || isUniqueItemType(entry.type)) continue
    const metadataId = gggMetadataIdForCatalogEntry(entry.type, entry)
    if (metadataId) out.push({ type: entry.type, id: entry.id, metadataId })
  }
  return out
}

export async function resolveGggMetadataId(league: string, type: ExchangeType, id: string, now = Date.now()): Promise<string | null> {
  const typical = gggMetadataIdForLine({ id })
  if (typical) return typical
  const entry = (await leagueCatalog(league, now)).byKey.get(`${type}:${id}`)
  return entry ? gggMetadataIdForLine(entry) : null
}

export interface GggPartnerLine {
  name: string
  id?: string
  type?: ExchangeType
  image?: string
}

/** Display data of exchange items: typical currencies from the static metadata, the rest via the league catalog. */
export async function resolveGggPartnerLines(league: string, metadataIds: string[], now = Date.now()): Promise<Map<string, GggPartnerLine>> {
  const catalog = await leagueCatalog(league, now)
  const out = new Map<string, GggPartnerLine>()
  for (const metadataId of metadataIds) {
    const typical = typicalByMetadataId.get(metadataId)
    if (typical) {
      out.set(metadataId, { name: TYPICAL_CURRENCY_META[typical].name, id: typical, type: 'Currency', image: TYPICAL_CURRENCY_META[typical].image })
      continue
    }
    const name = gggItemName(metadataId)
    const entry = name ? catalog.byName.get(normalizeGggItemName(name)) : undefined
    out.set(metadataId, entry
      ? { name: entry.name, id: entry.id, type: entry.type, ...(entry.image ? { image: entry.image } : {}) }
      : { name: name ?? metadataId.split('/').at(-1) ?? metadataId })
  }
  return out
}

export function resetGggItemLookupForTests(): void {
  catalogCache.clear()
  metadataIdByName = null
}
