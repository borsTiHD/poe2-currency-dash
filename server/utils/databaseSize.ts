import { stat } from 'node:fs/promises'
import { count, min, sql, type SQL } from 'drizzle-orm'
import type { DatabaseSizeInfo } from '~~/shared/types/poe'
import { resolveSqlitePath, useDb, type DatabaseHandle } from '~~/server/utils/db'
import { resolveSnapshotIntervalMinutes, resolveSnapshotRetentionDays } from '~~/server/utils/snapshotStore'
import { projectSnapshotBytes, type SnapshotGroupStats } from '~~/shared/utils/databaseSizeRating'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveRecordedTypes } from '~~/server/utils/recording'

type StorageSize = Pick<DatabaseSizeInfo, 'totalBytes' | 'walBytes' | 'freeBytes' | 'tables'>

async function fileSize(path: string): Promise<number> {
  return stat(path).then(info => info.size, () => 0)
}

function toNumber(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

async function sqliteFirstValue(handle: DatabaseHandle, query: SQL): Promise<number> {
  const db = handle.db as unknown as { all: (query: SQL) => unknown[] | Promise<unknown[]> }
  const rows = await db.all(query)
  const row = rows[0]
  if (!row || typeof row !== 'object') return 0
  return toNumber(Object.values(row)[0])
}

async function readSqliteSize(handle: DatabaseHandle): Promise<StorageSize> {
  const path = resolveSqlitePath()
  const [mainBytes, walBytes, freePages, pageSize] = await Promise.all([
    fileSize(path),
    fileSize(`${path}-wal`),
    sqliteFirstValue(handle, sql`PRAGMA freelist_count`),
    sqliteFirstValue(handle, sql`PRAGMA page_size`)
  ])
  return {
    totalBytes: mainBytes + walBytes,
    walBytes,
    freeBytes: freePages * pageSize,
    tables: []
  }
}

async function readPostgresSize(handle: DatabaseHandle): Promise<StorageSize> {
  const total = await handle.db.execute(sql`select pg_database_size(current_database()) as bytes`)
  const tables = await handle.db.execute(sql`
    select c.relname as name, pg_total_relation_size(c.oid) as bytes
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname = current_schema()
    order by bytes desc, name asc
  `)
  const totalRows = (total as unknown as { rows: Array<{ bytes: unknown }> }).rows
  const tableRows = (tables as unknown as { rows: Array<{ name: unknown, bytes: unknown }> }).rows
  return {
    totalBytes: toNumber(totalRows[0]?.bytes),
    walBytes: null,
    freeBytes: null,
    tables: tableRows.map(row => ({ name: String(row.name), bytes: toNumber(row.bytes) }))
  }
}

async function readSnapshotGroups(handle: DatabaseHandle): Promise<SnapshotGroupStats[]> {
  const { db, tables: { snapshots } } = handle
  const [rows, leagues] = await Promise.all([
    db
      .select({ league: snapshots.league, type: snapshots.type, count: count(), oldest: min(snapshots.t) })
      .from(snapshots)
      .groupBy(snapshots.league, snapshots.type),
    resolveRecordedLeagues()
  ])
  const types = new Set<string>(resolveRecordedTypes())
  return rows
    .filter(row => row.oldest !== null)
    .map(row => ({
      count: Number(row.count),
      oldest: Number(row.oldest),
      recorded: Boolean(leagues?.includes(row.league) && types.has(row.type))
    }))
}

/** Current database size: SQLite = main file + WAL (free pages reclaimable via VACUUM), PostgreSQL = whole database plus per-table sizes (incl. indexes/TOAST) of the app schema. Also projects the size once every league/category fills the retention window. */
export async function readDatabaseSize(now = Date.now()): Promise<DatabaseSizeInfo> {
  const handle = await useDb()
  const [storage, groups] = await Promise.all([
    handle.dialect === 'postgres' ? readPostgresSize(handle) : readSqliteSize(handle),
    readSnapshotGroups(handle)
  ])
  const retentionDays = resolveSnapshotRetentionDays()
  const snapshotBytes = storage.tables.find(table => table.name === 'snapshots')?.bytes ?? storage.totalBytes
  const projectedSnapshotBytes = projectSnapshotBytes({
    snapshotBytes,
    groups,
    now,
    retentionMs: retentionDays * 86_400_000,
    intervalMs: resolveSnapshotIntervalMinutes() * 60_000
  })
  return {
    ...storage,
    snapshotCount: groups.reduce((sum, group) => sum + group.count, 0),
    projectedBytes: projectedSnapshotBytes === null ? null : Math.round(storage.totalBytes - snapshotBytes + projectedSnapshotBytes),
    retentionDays
  }
}
