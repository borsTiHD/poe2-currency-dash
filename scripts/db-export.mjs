import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

export const EXPORT_FORMAT = 'poe2-currency-dash-db-export'
export const EXPORT_VERSION = 1
const OBSOLETE_SNAPSHOT_TYPES = new Set(['TrackedBases'])

function tableExists(db, table) {
  return Boolean(db.prepare(`SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table))
}

function tableColumns(db, table) {
  return db.prepare(`PRAGMA table_info("${table}")`).all().map(row => row.name)
}

function parseJsonObject(value, label) {
  if (value === null || value === undefined) return null
  const parsed = typeof value === 'string' ? JSON.parse(value) : value
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} is not a JSON object`)
  }
  return parsed
}

function numberOrNull(value) {
  return value === null || value === undefined ? null : Number(value)
}

export function exportDatabase(dbPath, outPath) {
  const sourcePath = resolve(process.cwd(), dbPath)
  if (!existsSync(sourcePath)) {
    throw new Error(`Source database not found: ${sourcePath}`)
  }

  const db = new DatabaseSync(sourcePath, { readOnly: true })
  try {
    if (!tableExists(db, 'snapshots')) {
      throw new Error(`Source database has no snapshots table: ${sourcePath}`)
    }

    const snapshotColumns = tableColumns(db, 'snapshots')
    const volumesSelect = snapshotColumns.includes('volumes') ? 'volumes' : 'NULL AS volumes'
    const snapshotRows = db
      .prepare(`SELECT league, type, t, rates, ${volumesSelect} FROM snapshots ORDER BY league, type, t`)
      .all()

    const snapshots = []
    let skippedLegacy = 0
    for (const row of snapshotRows) {
      const type = String(row.type)
      if (OBSOLETE_SNAPSHOT_TYPES.has(type)) {
        skippedLegacy++
        continue
      }
      const rates = parseJsonObject(row.rates, `snapshot ${row.league}/${type}/${row.t} rates`)
      if (!rates) {
        throw new Error(`snapshot ${row.league}/${type}/${row.t} has no rates`)
      }
      const volumes = parseJsonObject(row.volumes, `snapshot ${row.league}/${type}/${row.t} volumes`)
      snapshots.push({
        league: String(row.league),
        type,
        t: Number(row.t),
        rates,
        volumes
      })
    }

    const quoteTable = tableExists(db, 'tracked_item_quotes')
      ? 'tracked_item_quotes'
      : (tableExists(db, 'tracked_base_quotes') ? 'tracked_base_quotes' : null)
    const trackedItemQuotes = []
    if (quoteTable) {
      const quoteRows = db
        .prepare(`SELECT league, profile_id, updated_at, price, listing_count, sample_count, total_matches FROM "${quoteTable}" ORDER BY league, profile_id`)
        .all()
      for (const row of quoteRows) {
        trackedItemQuotes.push({
          league: String(row.league),
          profileId: String(row.profile_id),
          updatedAt: Number(row.updated_at),
          price: Number(row.price),
          listingCount: numberOrNull(row.listing_count),
          sampleCount: numberOrNull(row.sample_count),
          totalMatches: numberOrNull(row.total_matches)
        })
      }
    }

    const targetPath = resolve(process.cwd(), outPath)
    mkdirSync(dirname(targetPath), { recursive: true })
    const payload = {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      snapshots,
      trackedItemQuotes
    }
    writeFileSync(targetPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')

    return {
      targetPath,
      snapshotCount: snapshots.length,
      quoteCount: trackedItemQuotes.length,
      skippedLegacy,
      quoteTable
    }
  } finally {
    db.close()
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
    if (token === '--db' || token === '--out') {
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
    console.log(`Usage: pnpm db:export [--db <sqlite-path>] [--out <json-path>]

Exports snapshots and tracked item quotes from a SQLite database to a portable JSON file.
Defaults: --db ${process.env.NUXT_DATABASE_PATH?.trim() || '.data/snapshots.sqlite'}, --out .data/snapshots-export.json`)
    return
  }
  const dbPath = args.db || process.env.NUXT_DATABASE_PATH?.trim() || '.data/snapshots.sqlite'
  const outPath = args.out || '.data/snapshots-export.json'
  const result = exportDatabase(dbPath, outPath)
  if (result.skippedLegacy > 0) {
    console.warn(`Skipped ${result.skippedLegacy} obsolete legacy snapshot row(s) (${[...OBSOLETE_SNAPSHOT_TYPES].join(', ')}).`)
  }
  console.log(`Exported ${result.snapshotCount} snapshot(s) and ${result.quoteCount} tracked item quote(s) to ${result.targetPath}`)
  if (!result.quoteTable) {
    console.log('No tracked item quotes table found; exported no quotes.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main()
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
  }
}
