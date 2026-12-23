import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import {
  DEFAULT_SQLITE_PATH,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  OBSOLETE_SNAPSHOT_TYPES,
  connectPostgres,
  describeTarget,
  parseArgs,
  postgresTableExists,
  resolveDatabaseTarget
} from './db-common.mjs'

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

const QUOTE_COLUMNS = 'league, profile_id, updated_at, price, listing_count, sample_count, total_matches'

function jsonText(column) {
  return `CASE WHEN typeof(${column}) = 'blob' THEN json(${column}) ELSE ${column} END`
}

function readSqliteRows(dbPath) {
  const sourcePath = resolve(process.cwd(), dbPath)
  if (!existsSync(sourcePath)) {
    throw new Error(`Source database not found: ${sourcePath}`)
  }
  const db = new DatabaseSync(sourcePath, { readOnly: true })
  try {
    if (!tableExists(db, 'snapshots')) {
      throw new Error(`Source database has no snapshots table: ${sourcePath}`)
    }
    const columns = tableColumns(db, 'snapshots')
    const sourceSelect = columns.includes('source') ? 'source' : 'NULL AS source'
    const volumesSelect = columns.includes('volumes') ? `${jsonText('volumes')} AS volumes` : 'NULL AS volumes'
    const snapshotRows = db
      .prepare(`SELECT league, type, t, ${jsonText('rates')} AS rates, ${volumesSelect}, ${sourceSelect} FROM snapshots ORDER BY league, type, t`)
      .all()
    const quoteTable = tableExists(db, 'tracked_item_quotes')
      ? 'tracked_item_quotes'
      : (tableExists(db, 'tracked_base_quotes') ? 'tracked_base_quotes' : null)
    const quoteRows = quoteTable
      ? db.prepare(`SELECT ${QUOTE_COLUMNS} FROM "${quoteTable}" ORDER BY league, profile_id`).all()
      : []
    return { snapshotRows, quoteRows, quoteTable }
  } finally {
    db.close()
  }
}

async function readPostgresRows(url) {
  const client = await connectPostgres(url)
  try {
    if (!await postgresTableExists(client, 'snapshots')) {
      throw new Error('Source database has no snapshots table')
    }
    const hasSource = (await client.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'snapshots' AND column_name = 'source'`)).rows.length > 0
    const snapshotRows = (await client.query(`SELECT league, type, t, rates, volumes, ${hasSource ? 'source' : 'NULL AS source'} FROM snapshots ORDER BY league, type, t`)).rows
    const quoteTable = await postgresTableExists(client, 'tracked_item_quotes') ? 'tracked_item_quotes' : null
    const quoteRows = quoteTable
      ? (await client.query(`SELECT ${QUOTE_COLUMNS} FROM tracked_item_quotes ORDER BY league, profile_id`)).rows
      : []
    return { snapshotRows, quoteRows, quoteTable }
  } finally {
    await client.end()
  }
}

export async function exportDatabase(target, outPath) {
  const { snapshotRows, quoteRows, quoteTable } = target.dialect === 'postgres'
    ? await readPostgresRows(target.url)
    : readSqliteRows(target.path)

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
      volumes,
      ...(row.source === 'ggg' ? { source: 'ggg' } : {})
    })
  }

  const trackedItemQuotes = quoteRows.map(row => ({
    league: String(row.league),
    profileId: String(row.profile_id),
    updatedAt: Number(row.updated_at),
    price: Number(row.price),
    listingCount: numberOrNull(row.listing_count),
    sampleCount: numberOrNull(row.sample_count),
    totalMatches: numberOrNull(row.total_matches)
  }))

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
}

async function main() {
  const args = parseArgs(process.argv.slice(2), ['--db', '--url', '--out'])
  if (args.help) {
    console.log(`Usage: pnpm db:export [--db <sqlite-path> | --url <postgres-url>] [--out <json-path>]

Exports snapshots and tracked item quotes from a SQLite or PostgreSQL database to a portable JSON file.
Defaults: source POE2_DATABASE_URL if set, else --db ${process.env.NUXT_DATABASE_PATH?.trim() || DEFAULT_SQLITE_PATH}; --out .data/snapshots-export.json`)
    return
  }
  const target = resolveDatabaseTarget(args)
  const outPath = args.out || '.data/snapshots-export.json'
  const result = await exportDatabase(target, outPath)
  if (result.skippedLegacy > 0) {
    console.warn(`Skipped ${result.skippedLegacy} obsolete legacy snapshot row(s) (${[...OBSOLETE_SNAPSHOT_TYPES].join(', ')}).`)
  }
  console.log(`Exported ${result.snapshotCount} snapshot(s) and ${result.quoteCount} tracked item quote(s) from ${describeTarget(target)} to ${result.targetPath}`)
  if (!result.quoteTable) {
    console.log('No tracked item quotes table found; exported no quotes.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
  })
}
