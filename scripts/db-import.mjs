import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { drizzle } from 'drizzle-orm/node-sqlite'
import { migrate } from 'drizzle-orm/node-sqlite/migrator'

export const EXPORT_FORMAT = 'poe2-currency-dash-db-export'
export const EXPORT_VERSION = 1
const OBSOLETE_SNAPSHOT_TYPES = new Set(['TrackedBases'])
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS_FOLDER = resolve(REPO_ROOT, 'server/database/migrations')

function listMigrationNames() {
  return readdirSync(MIGRATIONS_FOLDER, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()
}

function assertTargetImportable(targetPath) {
  if (!existsSync(targetPath)) return
  const db = new DatabaseSync(targetPath, { readOnly: true })
  try {
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
      .all()
      .map(row => String(row.name))
    if (!tables.length) return
    const expected = listMigrationNames()
    if (!tables.includes('__drizzle_migrations')) {
      throw new Error(`Target database is not empty and has no recognized migration history: ${targetPath}`)
    }
    const applied = db.prepare('SELECT name FROM __drizzle_migrations ORDER BY id').all().map(row => String(row.name))
    const isKnownPrefix = applied.length <= expected.length
      && applied.every((name, index) => name === expected[index])
    if (!isKnownPrefix) {
      throw new Error(`Target database has an old or incompatible migration history: ${targetPath}. Import into a new database file instead.`)
    }
  } finally {
    db.close()
  }
}

function asObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`)
  }
  return value
}

function asFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`)
  }
  return value
}

function asNullableNumber(value, label) {
  if (value === null || value === undefined) return null
  return asFiniteNumber(value, label)
}

function validateExport(data) {
  const root = asObject(data, 'Export file')
  if (root.format !== EXPORT_FORMAT) {
    throw new Error(`Unsupported export format: ${String(root.format)}`)
  }
  if (root.version !== EXPORT_VERSION) {
    throw new Error(`Unsupported export version: ${String(root.version)}`)
  }
  if (!Array.isArray(root.snapshots)) throw new Error('Export file snapshots must be an array')
  if (!Array.isArray(root.trackedItemQuotes)) throw new Error('Export file trackedItemQuotes must be an array')

  const snapshots = []
  let skippedLegacy = 0
  root.snapshots.forEach((entry, index) => {
    const snapshot = asObject(entry, `snapshot #${index}`)
    const league = typeof snapshot.league === 'string' ? snapshot.league : ''
    const type = typeof snapshot.type === 'string' ? snapshot.type : ''
    if (!league || !type) throw new Error(`snapshot #${index} is missing league or type`)
    if (OBSOLETE_SNAPSHOT_TYPES.has(type)) {
      skippedLegacy++
      return
    }
    const rates = asObject(snapshot.rates, `snapshot #${index} rates`)
    const volumes = snapshot.volumes === null || snapshot.volumes === undefined
      ? null
      : asObject(snapshot.volumes, `snapshot #${index} volumes`)
    snapshots.push({
      league,
      type,
      t: asFiniteNumber(snapshot.t, `snapshot #${index} t`),
      rates,
      volumes
    })
  })

  const quotes = root.trackedItemQuotes.map((entry, index) => {
    const quote = asObject(entry, `tracked item quote #${index}`)
    const league = typeof quote.league === 'string' ? quote.league : ''
    const profileId = typeof quote.profileId === 'string' ? quote.profileId : ''
    if (!league || !profileId) throw new Error(`tracked item quote #${index} is missing league or profileId`)
    return {
      league,
      profileId,
      updatedAt: asFiniteNumber(quote.updatedAt, `tracked item quote #${index} updatedAt`),
      price: asFiniteNumber(quote.price, `tracked item quote #${index} price`),
      listingCount: asNullableNumber(quote.listingCount, `tracked item quote #${index} listingCount`),
      sampleCount: asNullableNumber(quote.sampleCount, `tracked item quote #${index} sampleCount`),
      totalMatches: asNullableNumber(quote.totalMatches, `tracked item quote #${index} totalMatches`)
    }
  })

  return { snapshots, quotes, skippedLegacy }
}

export function importDatabase(inputPath, dbPath) {
  const resolvedInput = resolve(process.cwd(), inputPath)
  if (!existsSync(resolvedInput)) {
    throw new Error(`Export file not found: ${resolvedInput}`)
  }
  const raw = JSON.parse(readFileSync(resolvedInput, 'utf8'))
  const { snapshots, quotes, skippedLegacy } = validateExport(raw)
  const targetPath = resolve(process.cwd(), dbPath)
  mkdirSync(dirname(targetPath), { recursive: true })
  assertTargetImportable(targetPath)

  const db = drizzle({ connection: { path: targetPath } })
  const sqlite = db.$client
  try {
    migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })

    sqlite.exec('BEGIN IMMEDIATE')
    try {
      const insertSnapshot = sqlite.prepare(`
        INSERT INTO snapshots (league, type, t, rates, volumes)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(league, type, t) DO UPDATE SET rates = excluded.rates, volumes = excluded.volumes
      `)
      for (const snapshot of snapshots) {
        insertSnapshot.run(
          snapshot.league,
          snapshot.type,
          snapshot.t,
          JSON.stringify(snapshot.rates),
          snapshot.volumes ? JSON.stringify(snapshot.volumes) : null
        )
      }

      const insertQuote = sqlite.prepare(`
        INSERT INTO tracked_item_quotes (league, profile_id, updated_at, price, listing_count, sample_count, total_matches)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(league, profile_id) DO UPDATE SET
          updated_at = excluded.updated_at,
          price = excluded.price,
          listing_count = excluded.listing_count,
          sample_count = excluded.sample_count,
          total_matches = excluded.total_matches
        WHERE excluded.updated_at >= tracked_item_quotes.updated_at
      `)
      for (const quote of quotes) {
        insertQuote.run(
          quote.league,
          quote.profileId,
          quote.updatedAt,
          quote.price,
          quote.listingCount,
          quote.sampleCount,
          quote.totalMatches
        )
      }

      sqlite.exec('COMMIT')
    } catch (err) {
      sqlite.exec('ROLLBACK')
      throw err
    }

    const snapshotCount = Number(sqlite.prepare('SELECT COUNT(*) AS count FROM snapshots').get().count)
    const quoteCount = Number(sqlite.prepare('SELECT COUNT(*) AS count FROM tracked_item_quotes').get().count)
    return {
      targetPath,
      importedSnapshots: snapshots.length,
      importedQuotes: quotes.length,
      snapshotCount,
      quoteCount,
      skippedLegacy
    }
  } finally {
    sqlite.close()
  }
}

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token === '--help' || token === '-h') {
      args.help = true
      continue
    }
    if (token === '--in' || token === '--db') {
      const value = argv[++i]
      if (!value) throw new Error(`Missing value for ${token}`)
      args[token.slice(2)] = value
      continue
    }
    throw new Error(`Unknown argument: ${token}`)
  }
  return args
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(`Usage: pnpm db:import [--in <json-path>] [--db <sqlite-path>]

Imports a portable JSON export into a fresh (or compatible current-schema) SQLite database,
initializing the current Drizzle baseline schema first.
Defaults: --in .data/snapshots-export.json, --db ${process.env.NUXT_DATABASE_PATH?.trim() || '.data/snapshots.sqlite'}`)
    return
  }
  const inputPath = args.in || '.data/snapshots-export.json'
  const dbPath = args.db || process.env.NUXT_DATABASE_PATH?.trim() || '.data/snapshots.sqlite'
  const result = importDatabase(inputPath, dbPath)
  if (result.skippedLegacy > 0) {
    console.warn(`Skipped ${result.skippedLegacy} obsolete legacy snapshot row(s) (${[...OBSOLETE_SNAPSHOT_TYPES].join(', ')}).`)
  }
  console.log(`Imported ${result.importedSnapshots} snapshot(s) and ${result.importedQuotes} tracked item quote(s) into ${result.targetPath}`)
  console.log(`Database now contains ${result.snapshotCount} snapshot(s) and ${result.quoteCount} tracked item quote(s).`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main()
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
  }
}
