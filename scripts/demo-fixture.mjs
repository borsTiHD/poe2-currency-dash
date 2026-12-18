import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '../shared/types/constants.ts'

const DEFAULT_URL = 'http://localhost:3000'
const DEFAULT_OUT = 'app/demo/fixture'
const LINE_FIELDS = [
  'id',
  'name',
  'image',
  'category',
  'primaryValue',
  'volumePrimaryValue',
  'baseType',
  'variant',
  'listingCount',
  'corrupted',
  'levelRequired',
  'tradeUrl'
]

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const [key, inline] = arg.slice(2).split('=', 2)
    args[key] = inline ?? argv[++i]
  }
  return args
}

function usage() {
  console.log(`Usage: pnpm demo:fixture [--url ${DEFAULT_URL}] [--league <name>] [--types Currency,Runes] [--out ${DEFAULT_OUT}]

Reads leagues and exchange data from a running poe2-currency-dash instance (its
server-side cache and upstream rate limiting apply) and writes the static demo
fixture used by the demo build (one JSON file per category + index.json).`)
}

async function getJson(baseUrl, path, query = {}) {
  const url = new URL(path, baseUrl)
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
  const response = await fetch(url, { signal: AbortSignal.timeout(5 * 60 * 1000) })
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`)
  return response.json()
}

function pickLine(line, item) {
  const merged = { ...line, name: item?.name ?? line.name, image: item?.image ?? line.image, category: item?.category ?? line.category }
  const out = {}
  for (const field of LINE_FIELDS) {
    if (merged[field] !== undefined && merged[field] !== null) out[field] = merged[field]
  }
  return out
}

function pickLeague(leagues, requested) {
  if (requested) {
    const match = leagues.find(league => league.id === requested || league.name === requested)
    if (!match) throw new Error(`League "${requested}" not found. Available: ${leagues.map(l => l.name).join(', ')}`)
    return match
  }
  return leagues.find(league => league.isCurrent && !/hardcore|\bhc\b/i.test(league.name))
    ?? leagues.find(league => league.isCurrent)
    ?? leagues[0]
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help !== undefined) {
    usage()
    return
  }
  const baseUrl = args.url || DEFAULT_URL
  const outDir = resolve(process.cwd(), args.out || DEFAULT_OUT)
  const types = args.types
    ? args.types.split(',').map(type => type.trim()).filter(Boolean)
    : EXCHANGE_TYPES.filter(type => type !== TRACKED_ITEMS_TYPE)
  const invalid = types.filter(type => !EXCHANGE_TYPES.includes(type) || type === TRACKED_ITEMS_TYPE)
  if (invalid.length) throw new Error(`Unsupported types: ${invalid.join(', ')}`)
  if (!types.includes('Currency')) throw new Error('The fixture must include the Currency category')

  const leagues = await getJson(baseUrl, '/api/leagues')
  if (!Array.isArray(leagues) || !leagues.length) throw new Error('No leagues returned')
  const league = pickLeague(leagues, args.league)
  console.log(`[demo-fixture] league "${league.name}" from ${baseUrl}`)

  const files = {}
  let provider
  for (const type of types) {
    try {
      const data = await getJson(baseUrl, '/api/exchange', { league: league.id, type })
      const lines = (data.lines ?? []).filter(line => typeof line.primaryValue === 'number' && line.primaryValue > 0)
      if (!lines.length) {
        console.warn(`[demo-fixture] ${type}: no lines, skipped`)
        continue
      }
      provider ??= data.provider
      const itemById = new Map([...(data.core?.items ?? []), ...(data.items ?? [])].map(item => [item.id, item]))
      files[type] = {
        type,
        core: { primary: data.core.primary, rates: data.core.rates, items: [] },
        lines: lines.map(line => pickLine(line, itemById.get(line.id))),
        items: []
      }
      console.log(`[demo-fixture] ${type}: ${lines.length} lines`)
    } catch (err) {
      console.warn(`[demo-fixture] ${type}: ${err instanceof Error ? err.message : err}, skipped`)
    }
  }
  if (!files.Currency) throw new Error('Currency data could not be loaded')

  mkdirSync(outDir, { recursive: true })
  for (const entry of readdirSync(outDir)) {
    if (entry.endsWith('.json')) rmSync(resolve(outDir, entry))
  }
  for (const [type, content] of Object.entries(files)) {
    writeFileSync(resolve(outDir, `${type}.json`), `${JSON.stringify(content)}\n`)
  }
  const index = {
    league: { id: `${league.name} (Demo)`, name: `${league.name} (Demo)`, isCurrent: true },
    sourceLeague: league.name,
    provider: provider ?? 'poe.ninja',
    generatedAt: new Date().toISOString(),
    types: Object.keys(files)
  }
  writeFileSync(resolve(outDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
  console.log(`[demo-fixture] wrote ${Object.keys(files).length} categories to ${outDir}`)
}

main().catch((err) => {
  console.error(`[demo-fixture] ${err instanceof Error ? err.message : err}`)
  process.exit(1)
})
