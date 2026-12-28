import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { diffRecords, hasDiff } from '../shared/utils/gggDataReport.ts'
import { buildTradeStatTable, buildTradeStatVariants } from '../shared/utils/tradeStats.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const DEFAULT_URL = 'https://www.pathofexile.com/api/trade2/data/stats'
const TRANSLATIONS_URL = 'https://repoe-fork.github.io/poe2/stat_translations'
const DEFAULT_TRANSLATIONS = ['stat', 'tablet_stat', 'sanctum_relic_stat', 'map_stat', 'endgame_map_stat'].map(name => `${TRANSLATIONS_URL}/${name}_descriptions.min.json`)
const DEFAULT_OUT = 'shared/data/tradeStats.json'
const REQUEST_TIMEOUT_MS = 60_000
/** A much shorter list than this is an error page or a changed format, not a patch. */
const MIN_STATS = 1000
const MIN_VARIANTS = 300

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
    console.log(`Usage: pnpm trade:stats [--file <stats.json>] [--translations <file,...>] [--out ${DEFAULT_OUT}]

Refreshes the modifier list of the price check (stat text -> GGG Trade stat id) with
one request to GGG, or from a saved answer (--file). The other wordings of the stats
(plural, "reduced", "Always") come from the RePoE stat descriptions (--translations for
saved files). Run it by hand after a game patch that adds modifiers and commit the
result. The file is only written when something changed.`)
    return
  }
  const out = resolve(process.cwd(), readOption('out') ?? DEFAULT_OUT)
  const stats = buildTradeStatTable(await loadJson(readOption('file') ?? DEFAULT_URL))
  const count = Object.keys(stats).length
  if (count < MIN_STATS) throw new Error(`Only ${count} stats found, expected at least ${MIN_STATS}; nothing written`)
  const translations = readOption('translations')?.split(',') ?? DEFAULT_TRANSLATIONS
  const variants = buildTradeStatVariants(stats, await Promise.all(translations.map(loadJson)))
  const variantCount = Object.keys(variants).length
  if (variantCount < MIN_VARIANTS) throw new Error(`Only ${variantCount} other wordings found, expected at least ${MIN_VARIANTS}; nothing written`)
  const previous = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {}
  const diff = diffRecords(previous.stats ?? {}, stats)
  const variantDiff = diffRecords(previous.variants ?? {}, variants)
  if (!hasDiff(diff) && !hasDiff(variantDiff)) {
    console.log(`No changes (${count} stats, ${variantCount} other wordings).`)
    return
  }
  mkdirSync(dirname(out), { recursive: true })
  const rows = record => Object.entries(record).map(([text, value]) => `    ${JSON.stringify(text)}: ${JSON.stringify(value)}`).join(',\n')
  writeFileSync(out, `{
  "source": ${JSON.stringify(DEFAULT_URL)},
  "translations": ${JSON.stringify(DEFAULT_TRANSLATIONS)},
  "updatedAt": ${JSON.stringify(new Date().toISOString())},
  "stats": {\n${rows(stats)}\n  },
  "variants": {\n${rows(variants)}\n  }\n}\n`)
  console.log(`${count} stats written to ${out} (${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} removed).`)
  console.log(`${variantCount} other wordings (${variantDiff.added.length} new, ${variantDiff.changed.length} changed, ${variantDiff.removed.length} removed).`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
