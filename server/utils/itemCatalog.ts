import { and, eq, lt, sql } from 'drizzle-orm'
import type { ExchangeItem, ExchangeType, ItemListEntry } from '~~/shared/types/poe'
import { SNAPSHOT_DAY_MS } from '~~/shared/types/constants'
import { useDb } from '~~/server/utils/db'

const UPSERT_CHUNK = 200
const MAX_TEXT_LENGTH = 300

export interface CatalogLine {
  id: string
  name?: string
  image?: string
  category?: string
  baseType?: string
  listingCount?: number
}

export interface CatalogEntry {
  id: string
  name: string
  image?: string
  category?: string
  baseType?: string
  listingCount?: number
  updatedAt: number
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, MAX_TEXT_LENGTH) : null
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
}

/**
 * Stores display metadata (name, icon, group, base type, listing count) of every
 * line of a category, so snapshot-only views (`/api/market`) can label ids without
 * an upstream request. Entries not seen within the retention window are pruned.
 */
export async function upsertItemCatalog(
  league: string,
  type: ExchangeType,
  lines: CatalogLine[],
  items: ExchangeItem[] = [],
  retentionDays?: number
): Promise<number> {
  const itemsById = new Map(items.map(item => [item.id, item]))
  const now = Date.now()
  const seen = new Set<string>()
  const rows = []
  for (const line of lines) {
    if (!line?.id || seen.has(line.id)) continue
    seen.add(line.id)
    const item = itemsById.get(line.id)
    rows.push({
      league,
      type,
      id: line.id,
      name: text(line.name) ?? text(item?.name) ?? line.id,
      image: text(line.image) ?? text(item?.image),
      category: text(line.category) ?? text(item?.category),
      baseType: text(line.baseType),
      listingCount: count(line.listingCount),
      updatedAt: now
    })
  }
  if (!rows.length) return 0

  const { db, tables: { itemCatalog } } = await useDb()
  for (let index = 0; index < rows.length; index += UPSERT_CHUNK) {
    await db
      .insert(itemCatalog)
      .values(rows.slice(index, index + UPSERT_CHUNK))
      .onConflictDoUpdate({
        target: [itemCatalog.league, itemCatalog.type, itemCatalog.id],
        set: {
          name: sql`case when excluded.name = excluded.id then ${itemCatalog.name} else excluded.name end`,
          image: sql`coalesce(excluded.image, ${itemCatalog.image})`,
          category: sql`coalesce(excluded.category, ${itemCatalog.category})`,
          baseType: sql`coalesce(excluded.base_type, ${itemCatalog.baseType})`,
          listingCount: sql`excluded.listing_count`,
          updatedAt: sql`excluded.updated_at`
        }
      })
  }
  if (retentionDays && retentionDays > 0) {
    await db.delete(itemCatalog).where(and(
      eq(itemCatalog.league, league),
      eq(itemCatalog.type, type),
      lt(itemCatalog.updatedAt, now - retentionDays * SNAPSHOT_DAY_MS)
    ))
  }
  return rows.length
}

export async function readItemCatalog(league: string, type: ExchangeType): Promise<Map<string, CatalogEntry>> {
  const { db, tables: { itemCatalog } } = await useDb()
  const rows = await db
    .select()
    .from(itemCatalog)
    .where(and(eq(itemCatalog.league, league), eq(itemCatalog.type, type)))
  const out = new Map<string, CatalogEntry>()
  for (const row of rows) {
    out.set(row.id, {
      id: row.id,
      name: row.name,
      ...(row.image ? { image: row.image } : {}),
      ...(row.category ? { category: row.category } : {}),
      ...(row.baseType ? { baseType: row.baseType } : {}),
      ...(row.listingCount == null ? {} : { listingCount: Number(row.listingCount) }),
      updatedAt: Number(row.updatedAt)
    })
  }
  return out
}

export type LeagueCatalogEntry = ItemListEntry

/** Names, icons and base types of every cataloged line of a league (all categories). */
export async function readLeagueCatalog(league: string): Promise<LeagueCatalogEntry[]> {
  const { db, tables: { itemCatalog } } = await useDb()
  const rows = await db
    .select({ type: itemCatalog.type, id: itemCatalog.id, name: itemCatalog.name, image: itemCatalog.image, baseType: itemCatalog.baseType })
    .from(itemCatalog)
    .where(eq(itemCatalog.league, league))
  return rows.map(row => ({
    type: row.type as ExchangeType,
    id: row.id,
    name: row.name,
    ...(row.image ? { image: row.image } : {}),
    ...(row.baseType && row.baseType !== row.name ? { baseType: row.baseType } : {})
  }))
}
