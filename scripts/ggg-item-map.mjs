import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { diffRecords, hasDiff, itemMapReport } from '../shared/utils/gggDataReport.ts'
import { buildGggItemMap, collectExchangeItemIds, completedExchangeHours } from '../shared/utils/gggItems.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const DEFAULT_BASE_ITEMS = 'https://repoe-fork.github.io/poe2/base_items.min.json'
const DEFAULT_EXCHANGE_URL = 'https://web.poecdn.com/api/currency-exchange/poe2'
const DEFAULT_OUT = 'shared/data/gggItems.json'
const DEFAULT_HOURS = 6
const MAX_HOURS = 48
const REQUEST_SPACING_MS = 2000
const REQUEST_TIMEOUT_MS = 2 * 60 * 1000

function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const [key, inline] = arg.slice(2).split('=', 2)
    const next = argv[i + 1]
    args[key] = inline ?? (next === undefined || next.startsWith('--') ? '' : argv[++i])
  }
  return args
}

function usage() {
  console.log(`Usage: pnpm ggg:item-map [--hours ${DEFAULT_HOURS}] [--base-items <url|file>] [--exchange <file,...>] [--out ${DEFAULT_OUT}] [--report <file>] [--fresh]

Builds the GGG Currency Exchange item map (metadata id -> name/art path).
Item ids come from the last completed hours of the public GGG Currency Exchange
(realm poe2, all leagues; never the running hour) or from local --exchange files.
Names come from the RePoE PoE2 base_items export. Entries of the existing map are
kept (ids only seen in older hours stay mapped) unless --fresh is given.
The file is only written when items changed; --report appends the changes as Markdown.
Commit the result.`)
}

function userAgent() {
  const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'))
  return buildUserAgent({ version: pkg.version, contact: parseContact(process.env.POE2_CONTACT).contact })
}

async function fetchJson(url, headers) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`)
  return response.json()
}

async function loadJson(source, headers) {
  if (/^https?:\/\//.test(source)) return fetchJson(source, headers)
  return JSON.parse(readFileSync(resolve(process.cwd(), source), 'utf8'))
}

const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms))

async function collectFromExchange(hours, headers) {
  const ids = new Set()
  const fetched = []
  for (const [index, hour] of hours.entries()) {
    if (index > 0) await sleep(REQUEST_SPACING_MS)
    const data = await fetchJson(`${DEFAULT_EXCHANGE_URL}/${hour}`, headers)
    const hourIds = collectExchangeItemIds(data)
    for (const id of hourIds) ids.add(id)
    fetched.push(hour)
    console.log(`${new Date(hour * 1000).toISOString()}: ${Array.isArray(data.markets) ? data.markets.length : 0} markets, ${hourIds.size} items`)
  }
  return { ids, fetched }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help !== undefined) {
    usage()
    return
  }
  const headers = { 'User-Agent': userAgent(), 'Accept': 'application/json' }
  const out = resolve(process.cwd(), args.out || DEFAULT_OUT)
  const baseItemsSource = args['base-items'] || DEFAULT_BASE_ITEMS

  let exchangeIds
  let exchangeHours
  if (args.exchange) {
    exchangeIds = new Set()
    for (const file of args.exchange.split(',').map(part => part.trim()).filter(Boolean)) {
      for (const id of collectExchangeItemIds(await loadJson(file))) exchangeIds.add(id)
    }
    exchangeHours = []
  } else {
    const hours = Number(args.hours ?? DEFAULT_HOURS)
    if (!Number.isInteger(hours) || hours < 1 || hours > MAX_HOURS) throw new Error(`--hours must be an integer between 1 and ${MAX_HOURS}`)
    const collected = await collectFromExchange(completedExchangeHours(Date.now(), hours), headers)
    exchangeIds = collected.ids
    exchangeHours = collected.fetched
  }

  console.log(`Loading base items from ${baseItemsSource}`)
  const baseItems = await loadJson(baseItemsSource, headers)
  const existing = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null
  const previous = args.fresh === undefined ? existing : null

  const { map, unnamed } = buildGggItemMap({
    baseItems,
    exchangeIds,
    previous,
    baseItemsSource,
    exchangeHours,
    generatedAt: new Date().toISOString()
  })

  const diff = diffRecords(existing?.items ?? {}, map.items)
  if (existing && !hasDiff(diff)) {
    console.log(`No changes (${Object.keys(map.items).length} items, ${exchangeIds.size} ids in this run)`)
  } else {
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, `${JSON.stringify(map, null, 2)}\n`)
    console.log(`Wrote ${Object.keys(map.items).length} items to ${out} (${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} removed, ${exchangeIds.size} ids in this run)`)
  }
  if (args.report) appendFileSync(resolve(process.cwd(), args.report), `${itemMapReport(existing?.items ?? {}, map.items, unnamed)}\n`)
  if (unnamed.length) {
    console.warn(`${unnamed.length} ids without a name in the base items export:`)
    for (const id of unnamed) console.warn(`  ${id}`)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
