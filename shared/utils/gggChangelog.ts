import { cleanReportText } from './gggDataReport.ts'

export const GGG_CHANGELOG_URL = 'https://www.pathofexile.com/developer/docs/changelog'
export const GGG_CHANGELOG_LABEL = 'ggg-changelog'
const MARKER = /<!-- ggg-changelog: ([\w, -]*) -->/g

export interface GggChangelogEntry {
  /** Anchor on the changelog page, e.g. `2-1-0-0`. */
  id: string
  title: string
}

/** Versions of the GGG developer changelog, newest first. */
export function parseGggChangelog(html: string): GggChangelogEntry[] {
  return [...html.matchAll(/<h3>([^<]*)<a class="self-link" href="#([\w-]+)"/g)]
    .map(match => ({ id: match[2]!, title: cleanReportText(match[1]!).replace(/:$/, '') }))
}

/** Ids that earlier issues already reported (hidden marker in the issue text). */
export function reportedChangelogIds(issueBodies: Iterable<string | null | undefined>): Set<string> {
  const ids = new Set<string>()
  for (const body of issueBodies) {
    for (const match of (body ?? '').matchAll(MARKER)) {
      for (const id of match[1]!.split(',')) if (id.trim()) ids.add(id.trim())
    }
  }
  return ids
}

export function buildChangelogIssue(entries: GggChangelogEntry[]): { title: string, body: string, labels: string[] } {
  const names = entries.slice(0, 3).map(entry => entry.title).join(', ')
  return {
    title: `GGG API changelog: ${names}${entries.length > 3 ? ` and ${entries.length - 3} more` : ''}`,
    labels: [GGG_CHANGELOG_LABEL],
    body: [
      'The GGG developer changelog has new versions:',
      '',
      ...entries.map(entry => `- [${entry.title}](${GGG_CHANGELOG_URL}#${entry.id})`),
      '',
      'Please check:',
      '',
      '- [ ] New PoE2 endpoints, above all stashes',
      '- [ ] App registration open again',
      '- [ ] Changes to the Currency Exchange endpoint (format, rate limits, removal of old hours)',
      '',
      'Close this issue when done. Reported versions are not reported again.',
      '',
      `<!-- ggg-changelog: ${entries.map(entry => entry.id).join(', ')} -->`
    ].join('\n')
  }
}
