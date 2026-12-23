import { existsSync, mkdirSync, readFileSync } from 'node:fs'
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
  isKnownMigrationPrefix,
  listMigrationNames,
  migrationsFolder,
  parseArgs,
  resolveDatabaseTarget
} from './db-common.mjs'

const INSERT_BATCH_SIZE = 500

function assertSqliteTargetImportable(targetPath) {
  if (!existsSync(targetPath)) return
  const db = new DatabaseSync(targetPath, { readOnly: true })
  try {
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
      .all()
      .map(row => String(row.name))
    if (!tables.length) return
    if (!tables.includes('__drizzle_migrations')) {
      throw new Error(`Target database is not empty and has no recognized migration history: ${targetPath}`)
    }
    const applied = db.prepare('SELECT name FROM __drizzle_migrations ORDER BY id').all().map(row => String(row.name))
    if (!isKnownMigrationPrefix(applied, listMigrationNames('sqlite'))) {
      throw new Error(`Target database has an old or incompatible migration history: ${targetPath}. Import into a new database file instead.`)
    }
  } finally {
    db.close()
  }
}

async function assertPostgresTargetImportable(client, label) {
  const tables = (await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`)).rows
  if (!tables.length) return
  const history = await client.query(`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS found`)
  if (!history.rows[0]?.found) {
    throw new Error(`Target database is not empty and has no recognized migration history: ${label}`)
  }
  const applied = (await client.query('SELECT name FROM drizzle.__drizzle_migrations ORDER BY id')).rows.map(row => String(row.name))
  if (!isKnownMigrationPrefix(applied, listMigrationNames('postgres'))) {
    throw new Error(`Target database has an old or incompatible migration history: ${label}. Import into an empty database instead.`)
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
      volumes,
      source: snapshot.source === 'ggg' ? 'ggg' : null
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

function readExport(inputPath) {
  const resolvedInput = resolve(process.cwd(), inputPath)
  if (!existsSync(resolvedInput)) {
    throw new Error(`Export file not found: ${resolvedInput}`)
  }
  return validateExport(JSON.parse(readFileSync(resolvedInput, 'utf8')))
}

async function importIntoSqlite(dbPath, snapshots, quotes) {
  const { drizzle } = await import('drizzle-orm/node-sqlite')
  const { migrate } = await import('drizzle-orm/node-sqlite/migrator')
  const targetPath = resolve(process.cwd(), dbPath)
  mkdirSync(dirname(targetPath), { recursive: true })
  assertSqliteTargetImportable(targetPath)

  const db = drizzle({ connection: { path: targetPath } })
  const sqlite = db.$client
  try {
    migrate(db, { migrationsFolder: migrationsFolder('sqlite') })

    sqlite.exec('BEGIN IMMEDIATE')
    try {
      const insertSnapshot = sqlite.prepare(`
        INSERT INTO snapshots (league, type, t, rates, volumes, source)
        VALUES (?, ?, ?, jsonb(?), jsonb(?), ?)
        ON CONFLICT(league, type, t) DO UPDATE SET rates = excluded.rates, volumes = excluded.volumes, source = excluded.source
        WHERE excluded.source IS NULL OR snapshots.source IS NOT NULL
      `)
      for (const snapshot of snapshots) {
        insertSnapshot.run(
          snapshot.league,
          snapshot.type,
          snapshot.t,
          JSON.stringify(snapshot.rates),
          snapshot.volumes ? JSON.stringify(snapshot.volumes) : null,
          snapshot.source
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

    return {
      snapshotCount: Number(sqlite.prepare('SELECT COUNT(*) AS count FROM snapshots').get().count),
      quoteCount: Number(sqlite.prepare('SELECT COUNT(*) AS count FROM tracked_item_quotes').get().count)
    }
  } finally {
    sqlite.close()
  }
}

function valuePlaceholders(rowCount, casts) {
  const rows = []
  for (let row = 0; row < rowCount; row++) {
    const cells = casts.map((cast, column) => `$${row * casts.length + column + 1}${cast}`)
    rows.push(`(${cells.join(', ')})`)
  }
  return rows.join(', ')
}

async function insertBatches(client, rows, toParams, buildSql) {
  for (let start = 0; start < rows.length; start += INSERT_BATCH_SIZE) {
    const batch = rows.slice(start, start + INSERT_BATCH_SIZE)
    await client.query(buildSql(batch.length), batch.flatMap(toParams))
  }
}

async function importIntoPostgres(url, label, snapshots, quotes) {
  const { drizzle } = await import('drizzle-orm/node-postgres')
  const { migrate } = await import('drizzle-orm/node-postgres/migrator')
  const client = await connectPostgres(url)
  try {
    await assertPostgresTargetImportable(client, label)
    await migrate(drizzle({ client }), { migrationsFolder: migrationsFolder('postgres') })

    await client.query('BEGIN')
    try {
      await insertBatches(
        client,
        snapshots,
        snapshot => [
          snapshot.league,
          snapshot.type,
          snapshot.t,
          JSON.stringify(snapshot.rates),
          snapshot.volumes ? JSON.stringify(snapshot.volumes) : null,
          snapshot.source
        ],
        count => `
          INSERT INTO snapshots (league, type, t, rates, volumes, source)
          VALUES ${valuePlaceholders(count, ['', '', '', '::jsonb', '::jsonb', ''])}
          ON CONFLICT (league, type, t) DO UPDATE SET rates = excluded.rates, volumes = excluded.volumes, source = excluded.source
        WHERE excluded.source IS NULL OR snapshots.source IS NOT NULL
        `
      )
      await insertBatches(
        client,
        quotes,
        quote => [
          quote.league,
          quote.profileId,
          quote.updatedAt,
          quote.price,
          quote.listingCount,
          quote.sampleCount,
          quote.totalMatches
        ],
        count => `
          INSERT INTO tracked_item_quotes (league, profile_id, updated_at, price, listing_count, sample_count, total_matches)
          VALUES ${valuePlaceholders(count, ['', '', '', '', '', '', ''])}
          ON CONFLICT (league, profile_id) DO UPDATE SET
            updated_at = excluded.updated_at,
            price = excluded.price,
            listing_count = excluded.listing_count,
            sample_count = excluded.sample_count,
            total_matches = excluded.total_matches
          WHERE excluded.updated_at >= tracked_item_quotes.updated_at
        `
      )
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    }

    const countRows = async table => Number((await client.query(`SELECT COUNT(*) AS count FROM ${table}`)).rows[0].count)
    return {
      snapshotCount: await countRows('snapshots'),
      quoteCount: await countRows('tracked_item_quotes')
    }
  } finally {
    await client.end()
  }
}

export async function importDatabase(inputPath, target) {
  const { snapshots, quotes, skippedLegacy } = readExport(inputPath)
  const label = describeTarget(target)
  const counts = target.dialect === 'postgres'
    ? await importIntoPostgres(target.url, label, snapshots, quotes)
    : await importIntoSqlite(target.path, snapshots, quotes)
  return {
    targetLabel: target.dialect === 'sqlite' ? resolve(process.cwd(), target.path) : label,
    importedSnapshots: snapshots.length,
    importedQuotes: quotes.length,
    ...counts,
    skippedLegacy
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2), ['--in', '--db', '--url'])
  if (args.help) {
    console.log(`Usage: pnpm db:import [--in <json-path>] [--db <sqlite-path> | --url <postgres-url>]

Imports a portable JSON export into a fresh (or compatible current-schema) SQLite or PostgreSQL database,
initializing the current Drizzle baseline schema first.
Defaults: --in .data/snapshots-export.json; target POE2_DATABASE_URL if set, else --db ${process.env.NUXT_DATABASE_PATH?.trim() || DEFAULT_SQLITE_PATH}`)
    return
  }
  const inputPath = args.in || '.data/snapshots-export.json'
  const result = await importDatabase(inputPath, resolveDatabaseTarget(args))
  if (result.skippedLegacy > 0) {
    console.warn(`Skipped ${result.skippedLegacy} obsolete legacy snapshot row(s) (${[...OBSOLETE_SNAPSHOT_TYPES].join(', ')}).`)
  }
  console.log(`Imported ${result.importedSnapshots} snapshot(s) and ${result.importedQuotes} tracked item quote(s) into ${result.targetLabel}`)
  console.log(`Database now contains ${result.snapshotCount} snapshot(s) and ${result.quoteCount} tracked item quote(s).`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
  })
}
