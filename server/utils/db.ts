/// <reference types="node" />
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { migrate } from 'drizzle-orm/node-sqlite/migrator'

function resolveDbPath(): string {
  const configured = process.env.NUXT_DATABASE_PATH?.trim()
  if (configured) return resolve(process.cwd(), configured)
  const dataDir = process.env.NUXT_DATA_DIR || process.env.NITRO_DATA_DIR || '.data'
  return resolve(process.cwd(), dataDir, 'snapshots.sqlite')
}

function createClient() {
  const path = resolveDbPath()
  mkdirSync(dirname(path), { recursive: true })
  const db = drizzle({ connection: { path } })
  db.$client.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;')
  migrate(db, { migrationsFolder: resolve(process.cwd(), 'server/database/migrations') })
  return db
}

let db: ReturnType<typeof createClient> | null = null

export function useDb() {
  if (!db) db = createClient()
  return db
}
