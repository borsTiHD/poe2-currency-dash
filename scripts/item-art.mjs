import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { diffRecords, hasDiff } from '../shared/utils/gggDataReport.ts'
import { buildItemArt, ITEM_ART_SOURCE_URL } from '../shared/utils/itemArt.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const DEFAULT_BASE_ITEMS = `${ITEM_ART_SOURCE_URL}/base_items.min.json`
const DEFAULT_UNIQUES = `${ITEM_ART_SOURCE_URL}/uniques.min.json`
const DEFAULT_OUT = 'shared/data/itemArt.json'
const REQUEST_TIMEOUT_MS = 60_000
/** Much shorter lists than these are an error page or a changed format, not a patch. */
const MIN_BASES = 1000
const MIN_UNIQUES = 200

function readOption(name) {
  const index = process.argv.indexOf(`--${name}`)
  return index < 0 ? undefined : process.argv[index + 1]
}

/** JSON from a URL or a local file. */
async function loadJson(source) {
  if (!/^https?:/.test(source)) return JSON.parse(readFileSync(resolve(process.cwd(), source), 'utf8'))
  const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'))
  const userAgent = buildUserAgent({ version: pkg.version, contact: parseContact(process.env.POE2_CONTACT).contact })
  const response = await fetch(source, { headers: { 'User-Agent': userAgent, 'Accept': 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`${source} -> HTTP ${response.status}`)
  return response.json()
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log(`Usage: pnpm item:art [--base-items <file>] [--uniques <file>] [--out ${DEFAULT_OUT}]

Refreshes the list of item pictures for the item preview (name -> picture path) from
the RePoE exports. Only the paths are stored, never the pictures. Run it by hand after
a game patch that adds items and commit the result. The file is only written when
something changed.`)
    return
  }
  const out = resolve(process.cwd(), readOption('out') ?? DEFAULT_OUT)
  const { bases, uniques } = buildItemArt(...await Promise.all([readOption('base-items') ?? DEFAULT_BASE_ITEMS, readOption('uniques') ?? DEFAULT_UNIQUES].map(loadJson)))
  const counts = [Object.keys(bases).length, Object.keys(uniques).length]
  if (counts[0] < MIN_BASES || counts[1] < MIN_UNIQUES) throw new Error(`Only ${counts[0]} base types and ${counts[1]} uniques found, expected at least ${MIN_BASES} and ${MIN_UNIQUES}; nothing written`)
  const previous = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {}
  const diffs = [diffRecords(previous.bases ?? {}, bases), diffRecords(previous.uniques ?? {}, uniques)]
  if (!diffs.some(hasDiff)) {
    console.log(`No changes (${counts[0]} base types, ${counts[1]} uniques).`)
    return
  }
  mkdirSync(dirname(out), { recursive: true })
  const rows = record => Object.entries(record).map(([name, path]) => `    ${JSON.stringify(name)}: ${JSON.stringify(path)}`).join(',\n')
  writeFileSync(out, `{
  "source": ${JSON.stringify(ITEM_ART_SOURCE_URL)},
  "updatedAt": ${JSON.stringify(new Date().toISOString())},
  "bases": {\n${rows(bases)}\n  },
  "uniques": {\n${rows(uniques)}\n  }\n}\n`)
  diffs.forEach((diff, i) => console.log(`${counts[i]} ${i ? 'uniques' : 'base types'} (${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} removed).`))
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
