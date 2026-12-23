/// <reference types="node" />
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { eq, sql } from 'drizzle-orm'
import type { AppDatabase, DatabaseTables } from '~~/server/utils/db'

const IMPORT_LOCK_KEY = 4_206_942_017
const INSERT_BATCH_SIZE = 500
const OBSOLETE_SNAPSHOT_TYPES = new Set(['TrackedBases'])
export const SQLITE_IMPORT_META_KEY = 'sqlite_import_completed_at'

export type SqliteImportStatus = 'no-source' | 'empty-source' | 'already-imported' | 'disabled' | 'imported'

export interface SqliteImportResult {
  status: SqliteImportStatus
  snapshots: number
  quotes: number
  skipped: number
}

interface SourceData {
  snapshots: Array<DatabaseTables['snapshots']['$inferInsert']>
  quotes: Array<DatabaseTables['trackedItemQuotes']['$inferInsert']>
  skipped: number
}

export type SqliteImportMode = 'enabled' | 'disabled' | 'unset'

export function resolveSqliteImportMode(env: NodeJS.ProcessEnv = process.env): SqliteImportMode {
  const value = env.NUXT_DATABASE_IMPORT_SQLITE?.trim().toLowerCase()
  if (!value) return 'unset'
  return value === 'true' || value === '1' || value === 'yes' || value === 'on' ? 'enabled' : 'disabled'
}

function tableNames(source: DatabaseSync): Set<string> {
  const rows = source.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as Array<{ name: string }>
  return new Set(rows.map(row => String(row.name)))
}

function parseNumberMap(value: unknown): Record<string, number> | null {
  if (value === null || value === undefined) return null
  let parsed: unknown = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      return null
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const out: Record<string, number> = {}
  for (const [key, raw] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof raw === 'number' && Number.isFinite(raw)) out[key] = raw
  }
  return out
}

function finiteOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function countSourceRows(path: string): number {
  const source = new DatabaseSync(path, { readOnly: true })
  try {
    const tables = tableNames(source)
    let total = 0
    for (const table of ['snapshots', 'tracked_item_quotes', 'tracked_base_quotes']) {
      if (!tables.has(table)) continue
      const row = source.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get() as { count: number }
      total += Number(row.count)
    }
    return total
  } finally {
    source.close()
  }
}

function readSource(path: string): SourceData {
  const source = new DatabaseSync(path, { readOnly: true })
  try {
    const tables = tableNames(source)
    const snapshots: SourceData['snapshots'] = []
    const quotes: SourceData['quotes'] = []
    let skipped = 0

    if (tables.has('snapshots')) {
      const columns = (source.prepare(`PRAGMA table_info("snapshots")`).all() as Array<{ name: string }>).map(row => row.name)
      const jsonText = (column: string) => `CASE WHEN typeof(${column}) = 'blob' THEN json(${column}) ELSE ${column} END`
      const volumes = columns.includes('volumes') ? `${jsonText('volumes')} AS volumes` : 'NULL AS volumes'
      const sourceColumn = columns.includes('source') ? 'source' : 'NULL AS source'
      const rows = source.prepare(`SELECT league, type, t, ${jsonText('rates')} AS rates, ${volumes}, ${sourceColumn} FROM snapshots`).all() as Array<Record<string, unknown>>
      for (const row of rows) {
        const type = String(row.type)
        const t = finiteOrNull(row.t)
        const rates = parseNumberMap(row.rates)
        if (OBSOLETE_SNAPSHOT_TYPES.has(type) || t === null || !rates) {
          skipped++
          continue
        }
        snapshots.push({ league: String(row.league), type, t, rates, volumes: parseNumberMap(row.volumes), source: row.source === 'ggg' ? 'ggg' : null })
      }
    }

    const quoteTable = tables.has('tracked_item_quotes')
      ? 'tracked_item_quotes'
      : (tables.has('tracked_base_quotes') ? 'tracked_base_quotes' : null)
    if (quoteTable) {
      const rows = source
        .prepare(`SELECT league, profile_id, updated_at, price, listing_count, sample_count, total_matches FROM "${quoteTable}"`)
        .all() as Array<Record<string, unknown>>
      for (const row of rows) {
        const updatedAt = finiteOrNull(row.updated_at)
        const price = finiteOrNull(row.price)
        if (updatedAt === null || price === null) {
          skipped++
          continue
        }
        quotes.push({
          league: String(row.league),
          profileId: String(row.profile_id),
          updatedAt,
          price,
          listingCount: finiteOrNull(row.listing_count),
          sampleCount: finiteOrNull(row.sample_count),
          totalMatches: finiteOrNull(row.total_matches)
        })
      }
    }

    return { snapshots, quotes, skipped }
  } finally {
    source.close()
  }
}

async function isAlreadyImported(db: AppDatabase, tables: DatabaseTables): Promise<boolean> {
  const [row] = await db.select({ key: tables.appMeta.key }).from(tables.appMeta).where(eq(tables.appMeta.key, SQLITE_IMPORT_META_KEY)).limit(1)
  return Boolean(row)
}

export async function importSqliteIntoPostgres(input: {
  db: AppDatabase
  tables: DatabaseTables
  sqlitePath: string
  enabled: boolean
  now?: number
}): Promise<SqliteImportResult> {
  const { db, tables, sqlitePath, enabled } = input
  const result: SqliteImportResult = { status: 'no-source', snapshots: 0, quotes: 0, skipped: 0 }
  if (!existsSync(sqlitePath)) return result
  if (await isAlreadyImported(db, tables)) return { ...result, status: 'already-imported' }

  if (!enabled) {
    return { ...result, status: countSourceRows(sqlitePath) > 0 ? 'disabled' : 'empty-source' }
  }

  const source = readSource(sqlitePath)
  if (!source.snapshots.length && !source.quotes.length) {
    return { ...result, status: 'empty-source', skipped: source.skipped }
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${IMPORT_LOCK_KEY})`)
    if (await isAlreadyImported(tx as unknown as AppDatabase, tables)) return { ...result, status: 'already-imported' as const }
    for (let start = 0; start < source.snapshots.length; start += INSERT_BATCH_SIZE) {
      await tx
        .insert(tables.snapshots)
        .values(source.snapshots.slice(start, start + INSERT_BATCH_SIZE))
        .onConflictDoUpdate({
          target: [tables.snapshots.league, tables.snapshots.type, tables.snapshots.t],
          set: { rates: sql`excluded.rates`, volumes: sql`excluded.volumes`, source: null },
          setWhere: sql`${tables.snapshots.source} is not null and excluded.source is null`
        })
    }
    for (let start = 0; start < source.quotes.length; start += INSERT_BATCH_SIZE) {
      await tx.insert(tables.trackedItemQuotes).values(source.quotes.slice(start, start + INSERT_BATCH_SIZE)).onConflictDoNothing()
    }
    await tx.insert(tables.appMeta).values({ key: SQLITE_IMPORT_META_KEY, value: new Date(input.now ?? Date.now()).toISOString() })
    return {
      status: 'imported' as const,
      snapshots: source.snapshots.length,
      quotes: source.quotes.length,
      skipped: source.skipped
    }
  })
}
