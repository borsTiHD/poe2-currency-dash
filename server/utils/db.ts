/// <reference types="node" />
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { sql, type AnyColumn, type SQL } from 'drizzle-orm'
import type { PgAsyncDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import * as postgresSchema from '~~/server/database/postgres/schema'
import * as sqliteSchema from '~~/server/database/sqlite/schema'
import { serverLog } from '~~/server/utils/serverLog'
import { importSqliteIntoPostgres, resolveSqliteImportMode } from '~~/server/utils/sqliteImport'

export type DatabaseDialect = 'sqlite' | 'postgres'

export type DatabaseConfig
  = | { dialect: 'sqlite', path: string }
    | { dialect: 'postgres', url: string }

export type DatabaseTables = typeof postgresSchema

export type AppDatabase = PgAsyncDatabase<PgQueryResultHKT>

export interface DatabaseHandle {
  dialect: DatabaseDialect
  db: AppDatabase
  tables: DatabaseTables
  close: () => Promise<void>
}

const POSTGRES_URL_PATTERN = /^postgres(?:ql)?:\/\//i

export function databaseMigrationsFolder(dialect: DatabaseDialect): string {
  return resolve(process.cwd(), 'server/database', dialect, 'migrations')
}

export function resolveSqlitePath(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.NUXT_DATABASE_PATH?.trim()
  if (configured) return resolve(process.cwd(), configured)
  const dataDir = env.NUXT_DATA_DIR || env.NITRO_DATA_DIR || '.data'
  return resolve(process.cwd(), dataDir, 'snapshots.sqlite')
}

export function resolveDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const url = env.NUXT_DATABASE_URL?.trim()
  if (!url) return { dialect: 'sqlite', path: resolveSqlitePath(env) }
  if (POSTGRES_URL_PATTERN.test(url)) return { dialect: 'postgres', url }
  throw new Error('Unsupported POE2_DATABASE_URL: only postgres:// or postgresql:// URLs are supported. Leave it empty to use the built-in SQLite database.')
}

async function openSqlite(path: string): Promise<DatabaseHandle> {
  const { drizzle } = await import('drizzle-orm/node-sqlite')
  const { migrate } = await import('drizzle-orm/node-sqlite/migrator')
  mkdirSync(dirname(path), { recursive: true })
  const db = drizzle({ connection: { path } })
  db.$client.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;')
  migrate(db, { migrationsFolder: databaseMigrationsFolder('sqlite') })
  return {
    dialect: 'sqlite',
    db: db as unknown as AppDatabase,
    tables: sqliteSchema as unknown as DatabaseTables,
    close: async () => { db.$client.close() }
  }
}

export async function importExistingSqlite(db: AppDatabase, tables: DatabaseTables, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const sqlitePath = resolveSqlitePath(env)
  const mode = resolveSqliteImportMode(env)
  if (mode === 'disabled') return
  const enabled = mode === 'enabled'
  let outcome
  try {
    outcome = await importSqliteIntoPostgres({ db, tables, sqlitePath, enabled })
  } catch (err) {
    if (!enabled) {
      serverLog.warn(`[db] could not inspect existing SQLite database at ${sqlitePath}`, err)
      return
    }
    throw new Error(`Importing the SQLite database at ${sqlitePath} into PostgreSQL failed; nothing was imported. Fix the file or set POE2_DATABASE_IMPORT_SQLITE=false to skip the import.`, { cause: err })
  }
  if (outcome.status === 'imported') {
    const skipped = outcome.skipped ? `, skipped ${outcome.skipped} invalid/obsolete row(s)` : ''
    serverLog.warn(`[db] imported ${outcome.snapshots} snapshot(s) and ${outcome.quotes} tracked item quote(s) from ${sqlitePath} into PostgreSQL${skipped}; existing PostgreSQL rows were kept. The SQLite file was left unchanged; POE2_DATABASE_IMPORT_SQLITE can be removed.`)
  } else if (outcome.status === 'disabled') {
    serverLog.warn(`[db] found an existing SQLite database at ${sqlitePath} that was not imported into PostgreSQL. Set POE2_DATABASE_IMPORT_SQLITE=true and restart to import its history, or POE2_DATABASE_IMPORT_SQLITE=false to silence this hint.`)
  } else if (enabled && outcome.status === 'already-imported') {
    serverLog.info('[db] the SQLite database was already imported into PostgreSQL; POE2_DATABASE_IMPORT_SQLITE can be removed.')
  } else if (enabled) {
    serverLog.warn(`[db] POE2_DATABASE_IMPORT_SQLITE is set but no SQLite data was found at ${sqlitePath}; nothing to import.`)
  }
}

async function openPostgres(url: string): Promise<DatabaseHandle> {
  const { Pool } = await import('pg')
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const { migrate } = await import('drizzle-orm/node-postgres/migrator')
  const pool = new Pool({ connectionString: url })
  pool.on('error', err => serverLog.warn('[db] idle PostgreSQL connection error', err))
  try {
    const db = drizzle({ client: pool })
    await migrate(db, { migrationsFolder: databaseMigrationsFolder('postgres') })
    await importExistingSqlite(db, postgresSchema)
    return {
      dialect: 'postgres',
      db,
      tables: postgresSchema,
      close: () => pool.end()
    }
  } catch (err) {
    await pool.end().catch(() => {})
    throw err
  }
}

export function openDatabase(config: DatabaseConfig): Promise<DatabaseHandle> {
  return config.dialect === 'postgres' ? openPostgres(config.url) : openSqlite(config.path)
}

type DatabaseFactory = () => Promise<DatabaseHandle>

let factory: DatabaseFactory | null = null
let pending: Promise<DatabaseHandle> | null = null

export function useDb(): Promise<DatabaseHandle> {
  if (pending) return pending
  const opening = factory ? factory() : openDatabase(resolveDatabaseConfig())
  pending = opening
  opening.catch(() => {
    if (pending === opening) pending = null
  })
  return opening
}

export function setDatabaseFactory(next: DatabaseFactory | null): void {
  factory = next
  pending = null
}

export async function closeDb(): Promise<void> {
  const current = pending
  pending = null
  if (!current) return
  const handle = await current.catch(() => null)
  await handle?.close()
}

/** Full JSON column for a select: SQLite stores snapshot JSON as JSONB blobs, so it is converted back to text (and decoded by the column) there. */
export function selectJsonColumn(dialect: DatabaseDialect, column: AnyColumn): SQL<unknown> {
  if (dialect === 'postgres') return sql<unknown>`${column}`.mapWith(column)
  return sql<unknown>`json(${column})`.mapWith(column)
}

/**
 * Some keys of a JSON column. PostgreSQL unpacks a large compressed value again for every `->` on the column, so the
 * value is read once first: `|| '{}'` gives an unpacked copy and `offset 0` keeps the planner from putting the column back in.
 */
export function selectJsonKeys(dialect: DatabaseDialect, column: AnyColumn, keys: string[]): SQL<unknown> {
  if (dialect === 'postgres') {
    const list = sql.join(keys.map(key => sql`${key}`), sql`, `)
    return sql<unknown>`(select jsonb_object_agg(k, d.v -> k) from (select ${column} || '{}'::jsonb as v offset 0) as d, unnest(array[${list}]::text[]) as k)`
  }
  const paths = sql.join(keys.map(key => sql`${sqliteJsonPath(key)}`), sql`, `)
  return sql<unknown>`json_extract(${column}, ${paths})`
}

export function readJsonKeys(dialect: DatabaseDialect, keys: string[], raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (dialect === 'postgres') {
    const value = typeof raw === 'string' ? safeJsonParse(raw) : raw
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out
    for (const key of keys) out[key] = (value as Record<string, unknown>)[key]
    return out
  }
  let values: unknown[]
  if (keys.length === 1) {
    values = [raw]
  } else {
    const parsed = typeof raw === 'string' ? safeJsonParse(raw) : undefined
    values = Array.isArray(parsed) ? parsed : []
  }
  keys.forEach((key, index) => {
    out[key] = values[index]
  })
  return out
}

function sqliteJsonPath(key: string): string {
  return `$."${key.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function safeJsonParse(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}
