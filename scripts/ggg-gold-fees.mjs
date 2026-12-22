import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { GOLD_FEE_SOURCE_URL, buildGoldFeeTable, parseGoldFeePage } from '../shared/utils/goldFees.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const DEFAULT_OUT = 'shared/data/gggGoldFees.json'
const REQUEST_TIMEOUT_MS = 60 * 1000
const MIN_ENTRIES = 50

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
  console.log(`Usage: pnpm ggg:gold-fees [--page <url|file>] [--out ${DEFAULT_OUT}] [--fresh]

Builds the Currency Exchange gold fee table (gold per unit, keyed by normalized item name)
from the poe2db Currency Exchange page (${GOLD_FEE_SOURCE_URL}). One request per run;
run it once per patch. Entries of the existing table are kept unless --fresh is given.
Commit the result.`)
}

function userAgent() {
  const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'))
  return buildUserAgent({ version: pkg.version, contact: parseContact(process.env.POE2_CONTACT).contact })
}

async function loadPage(source) {
  if (!/^https?:\/\//.test(source)) return readFileSync(resolve(process.cwd(), source), 'utf8')
  const response = await fetch(source, { headers: { 'User-Agent': userAgent(), 'Accept': 'text/html' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`${source} -> HTTP ${response.status}`)
  return response.text()
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help !== undefined) {
    usage()
    return
  }
  const source = args.page || GOLD_FEE_SOURCE_URL
  const out = resolve(process.cwd(), args.out || DEFAULT_OUT)
  console.log(`Loading ${source}`)
  const entries = parseGoldFeePage(await loadPage(source))
  if (entries.length < MIN_ENTRIES) throw new Error(`Only ${entries.length} fees found; the page layout probably changed`)
  const previous = args.fresh === undefined && existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null
  const table = buildGoldFeeTable(entries, { previous, generatedAt: new Date().toISOString(), source: GOLD_FEE_SOURCE_URL })
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, `${JSON.stringify(table, null, 2)}\n`)
  console.log(`Wrote ${Object.keys(table.fees).length} fees to ${out} (${entries.length} on the page)`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
