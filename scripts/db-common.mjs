import './env-alias.mjs'
import { readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const EXPORT_FORMAT = 'poe2-currency-dash-db-export'
export const EXPORT_VERSION = 1
export const OBSOLETE_SNAPSHOT_TYPES = new Set(['TrackedBases'])
export const DEFAULT_SQLITE_PATH = '.data/snapshots.sqlite'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const POSTGRES_URL_PATTERN = /^postgres(?:ql)?:\/\//i

export function migrationsFolder(dialect) {
  return resolve(REPO_ROOT, 'server/database', dialect, 'migrations')
}

export function listMigrationNames(dialect) {
  return readdirSync(migrationsFolder(dialect), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()
}

export function isKnownMigrationPrefix(applied, expected) {
  return applied.length <= expected.length && applied.every((name, index) => name === expected[index])
}

export function resolveDatabaseTarget(args, env = process.env) {
  if (args.db && args.url) throw new Error('Use either --db <sqlite-path> or --url <postgres-url>, not both')
  const url = args.url || (args.db ? '' : env.NUXT_DATABASE_URL?.trim())
  if (url) {
    if (!POSTGRES_URL_PATTERN.test(url)) {
      throw new Error('Unsupported database URL: only postgres:// or postgresql:// URLs are supported')
    }
    return { dialect: 'postgres', url }
  }
  return { dialect: 'sqlite', path: args.db || env.NUXT_DATABASE_PATH?.trim() || DEFAULT_SQLITE_PATH }
}

export function describeTarget(target) {
  if (target.dialect === 'sqlite') return target.path
  try {
    const parsed = new URL(target.url)
    return `postgres://${parsed.host}${parsed.pathname}`
  } catch {
    return 'postgres database'
  }
}

export async function connectPostgres(url) {
  const { default: pg } = await import('pg')
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  return client
}

export async function postgresTableExists(client, table) {
  const result = await client.query('SELECT to_regclass($1) IS NOT NULL AS found', [`public.${table}`])
  return Boolean(result.rows[0]?.found)
}

export function parseArgs(argv, valueFlags) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--help' || token === '-h') {
      args.help = true
      continue
    }
    if (valueFlags.includes(token)) {
      const value = argv[++i]
      if (!value) throw new Error(`Missing value for ${token}`)
      args[token.slice(2)] = value
      continue
    }
    throw new Error(`Unknown argument: ${token}`)
  }
  return args
}
