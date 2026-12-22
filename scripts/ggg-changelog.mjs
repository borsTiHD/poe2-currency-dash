import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { buildChangelogIssue, GGG_CHANGELOG_URL, parseGggChangelog, reportedChangelogIds } from '../shared/utils/gggChangelog.ts'
import { buildUserAgent, parseContact } from '../shared/utils/userAgent.ts'

const DEFAULT_KNOWN = '.github/ggg-changelog-known.json'
const MIN_ENTRIES = 10
const REQUEST_TIMEOUT_MS = 30 * 1000

const USAGE = `Usage: pnpm ggg:changelog [--known ${DEFAULT_KNOWN}] [--issues <file>] [--page <url|file>] [--out <file>]

Lists versions of the GGG developer changelog that are neither in the known list nor in
earlier issues (--issues: output of "gh issue list --json body"). With --out it writes the
GitHub issue (title, body, labels) as JSON when there are new versions.`

const readJson = file => JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'))

async function loadPage(source) {
  if (!/^https?:\/\//.test(source)) return readFileSync(resolve(process.cwd(), source), 'utf8')
  const userAgent = buildUserAgent({ version: readJson('package.json').version, contact: parseContact(process.env.POE2_CONTACT).contact })
  const response = await fetch(source, { headers: { 'User-Agent': userAgent, 'Accept': 'text/html' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`${source} -> HTTP ${response.status}`)
  return response.text()
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      known: { type: 'string', default: DEFAULT_KNOWN },
      issues: { type: 'string' },
      page: { type: 'string', default: GGG_CHANGELOG_URL },
      out: { type: 'string' },
      help: { type: 'boolean' }
    }
  })
  if (args.help) {
    console.log(USAGE)
    return
  }
  const entries = parseGggChangelog(await loadPage(args.page))
  if (entries.length < MIN_ENTRIES) throw new Error(`Only ${entries.length} versions found; the page layout probably changed`)
  const known = new Set(readJson(args.known))
  const reported = reportedChangelogIds(args.issues ? readJson(args.issues).map(issue => issue.body) : [])
  const fresh = entries.filter(entry => !known.has(entry.id) && !reported.has(entry.id))
  if (!fresh.length) {
    console.log(`No new versions (${entries.length} on the page)`)
    return
  }
  console.log(`New versions: ${fresh.map(entry => entry.title).join(', ')}`)
  if (args.out) writeFileSync(resolve(process.cwd(), args.out), JSON.stringify(buildChangelogIssue(fresh)))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
