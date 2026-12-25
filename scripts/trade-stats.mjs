import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { diffRecords, hasDiff } from '../shared/utils/gggDataReport.ts'
import { buildTradeStatTable } from '../shared/utils/tradeStats.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const DEFAULT_URL = 'https://www.pathofexile.com/api/trade2/data/stats'
const DEFAULT_OUT = 'shared/data/tradeStats.json'
const REQUEST_TIMEOUT_MS = 60_000
/** A much shorter list than this is an error page or a changed format, not a patch. */
const MIN_STATS = 1000

function readOption(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index < 0 ? undefined : process.argv[index + 1]
}

async function loadStats(file) {
  if (file) return JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'))
  const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'))
  const userAgent = buildUserAgent({ version: pkg.version, contact: parseContact(process.env.POE2_CONTACT).contact })
  const response = await fetch(DEFAULT_URL, { headers: { 'User-Agent': userAgent, 'Accept': 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`${DEFAULT_URL} -> HTTP ${response.status}`)
  return response.json()
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log(`Usage: pnpm trade:stats [--file <stats.json>] [--out ${DEFAULT_OUT}]

Refreshes the modifier list of the price check (stat text -> GGG Trade stat id) with
one request, or from a saved answer (--file). Run it by hand after a game patch that
adds modifiers and commit the result. The file is only written when stats changed.`)
    return
  }
  const out = resolve(process.cwd(), readOption('out') ?? DEFAULT_OUT)
  const stats = buildTradeStatTable(await loadStats(readOption('file')))
  const count = Object.keys(stats).length
  if (count < MIN_STATS) throw new Error(`Only ${count} stats found, expected at least ${MIN_STATS}; nothing written`)
  const previous = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')).stats : {}
  const diff = diffRecords(previous, stats)
  if (!hasDiff(diff)) {
    console.log(`No changes (${count} stats).`)
    return
  }
  mkdirSync(dirname(out), { recursive: true })
  const rows = Object.entries(stats).map(([text, ids]) => `    ${JSON.stringify(text)}: ${JSON.stringify(ids)}`)
  writeFileSync(out, `{\n  "source": ${JSON.stringify(DEFAULT_URL)},\n  "updatedAt": ${JSON.stringify(new Date().toISOString())},\n  "stats": {\n${rows.join(',\n')}\n  }\n}\n`)
  console.log(`${count} stats written to ${out} (${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} removed).`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
