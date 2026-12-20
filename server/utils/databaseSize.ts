import { stat } from 'node:fs/promises'
import { sql, type SQL } from 'drizzle-orm'
import type { DatabaseSizeInfo } from '~~/shared/types/poe'
import { resolveSqlitePath, useDb, type DatabaseHandle } from '~~/server/utils/db'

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

async function readSqliteSize(handle: DatabaseHandle): Promise<DatabaseSizeInfo> {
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

async function readPostgresSize(handle: DatabaseHandle): Promise<DatabaseSizeInfo> {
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

/** Current database size: SQLite = main file + WAL (free pages reclaimable via VACUUM), PostgreSQL = whole database plus per-table sizes (incl. indexes/TOAST) of the app schema. */
export async function readDatabaseSize(): Promise<DatabaseSizeInfo> {
  const handle = await useDb()
  return handle.dialect === 'postgres' ? readPostgresSize(handle) : readSqliteSize(handle)
}
