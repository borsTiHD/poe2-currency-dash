import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { diffRecords, hasDiff } from '../shared/utils/gggDataReport.ts'
import { buildModTiers, tiersByStat } from '../shared/utils/modTiers.ts'
import { buildTradeStatIndex } from '../shared/utils/tradeStats.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const SOURCE_URL = 'https://repoe-fork.github.io/poe2'
const DEFAULT_MODS = `${SOURCE_URL}/mods.min.json`
const DEFAULT_BY_BASE = `${SOURCE_URL}/mods_by_base.min.json`
const DEFAULT_STATS = 'shared/data/tradeStats.json'
const DEFAULT_OUT = 'shared/data/modTiers.json'
const REQUEST_TIMEOUT_MS = 60_000
/** Much less than this is an error page or a changed format, not a patch. */
const MIN_CLASSES = 30
const MIN_TIERS = 800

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
    console.log(`Usage: pnpm mod:tiers [--mods <file>] [--by-base <file>] [--out ${DEFAULT_OUT}]

Refreshes the tiers of prefixes and suffixes per item class for the item editor, from
two RePoE exports and the stat ids of ${DEFAULT_STATS}. Run it by hand after
a game patch, after pnpm trade:stats, and commit the result. The file is only written
when something changed.`)
    return
  }
  const out = resolve(process.cwd(), readOption('out') ?? DEFAULT_OUT)
  const [mods, byBase] = await Promise.all([loadJson(readOption('mods') ?? DEFAULT_MODS), loadJson(readOption('by-base') ?? DEFAULT_BY_BASE)])
  const { table, unlisted } = buildModTiers(mods, byBase, buildTradeStatIndex(await loadJson(DEFAULT_STATS)))
  const next = tiersByStat(table)
  const [classCount, tierCount] = [Object.keys(table.classes).length, Object.keys(next).length]
  if (classCount < MIN_CLASSES || tierCount < MIN_TIERS) {
    throw new Error(`Only ${tierCount} mods in ${classCount} item classes found, expected at least ${MIN_TIERS} in ${MIN_CLASSES}; nothing written`)
  }
  if (unlisted.length) console.log(`Without a GGG stat, left out:\n${unlisted.map(text => `  ${text.replace(/\n/g, ' / ')}`).join('\n')}`)
  const diff = diffRecords(existsSync(out) ? tiersByStat(JSON.parse(readFileSync(out, 'utf8'))) : {}, next)
  if (!hasDiff(diff)) {
    console.log(`No changes (${tierCount} mods in ${classCount} item classes).`)
    return
  }
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, `{
  "source": ${JSON.stringify(SOURCE_URL)},
  "updatedAt": ${JSON.stringify(new Date().toISOString())},
  "ladders": [\n${table.ladders.map(ladder => `    ${JSON.stringify(ladder)}`).join(',\n')}\n  ],
  "classes": {\n${Object.entries(table.classes).map(([name, stats]) => `    ${JSON.stringify(name)}: ${JSON.stringify(stats)}`).join(',\n')}\n  }\n}\n`)
  console.log(`${tierCount} mods in ${classCount} item classes written to ${out} (${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} removed).`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
