import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { GOLD_FEE_SOURCE_URL, buildGoldFeeTable, parseGoldFeePage } from '../shared/utils/goldFees.ts'
import { diffRecords, goldFeeReport, hasDiff } from '../shared/utils/gggDataReport.ts'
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
  console.log(`Usage: pnpm ggg:gold-fees [--page <url|file>] [--out ${DEFAULT_OUT}] [--report <file>] [--fresh]

Builds the Currency Exchange gold fee table (gold per unit, keyed by normalized item name)
from the poe2db Currency Exchange page (${GOLD_FEE_SOURCE_URL}). One request per run;
run it once per patch. Entries of the existing table are kept unless --fresh is given.
The file is only written when fees changed; --report appends the changes as Markdown.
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
  const existing = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null
  const previous = args.fresh === undefined ? existing : null
  const table = buildGoldFeeTable(entries, { previous, generatedAt: new Date().toISOString(), source: GOLD_FEE_SOURCE_URL })
  const diff = diffRecords(existing?.fees ?? {}, table.fees)
  if (existing && !hasDiff(diff)) {
    console.log(`No changes (${Object.keys(table.fees).length} fees, ${entries.length} on the page)`)
  } else {
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, `${JSON.stringify(table, null, 2)}\n`)
    console.log(`Wrote ${Object.keys(table.fees).length} fees to ${out} (${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} removed, ${entries.length} on the page)`)
  }
  if (args.report) appendFileSync(resolve(process.cwd(), args.report), `${goldFeeReport(existing?.fees ?? {}, table.fees)}\n`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
