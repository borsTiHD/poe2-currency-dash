import { describe, expect, it } from 'vitest'
import known from '../.github/ggg-changelog-known.json'
import { buildChangelogIssue, GGG_CHANGELOG_LABEL, parseGggChangelog, reportedChangelogIds } from '~~/shared/utils/gggChangelog'
import { cleanReportText, diffRecords, goldFeeReport, hasDiff, itemMapReport } from '~~/shared/utils/gggDataReport'

const PAGE = `
<article id="2-1-1-0">
    <h3>PoE2 - 1.1.0: <a class="self-link" href="#2-1-1-0"></a></h3>
    <ul><li>Added something.</li></ul>
</article>
<article id="3-29.3b"><h3>3.29.3b: <a class="self-link" href="#3-29-3b"></a></h3></article>
<h3>Not a version</h3>`

describe('GGG data report', () => {
  it('finds added, changed and removed entries', () => {
    const diff = diffRecords({ a: 1, b: 2, c: 3 }, { b: 2, c: 4, d: 5 })
    expect(diff).toEqual({ added: ['d'], changed: ['c'], removed: ['a'] })
    expect(hasDiff(diff)).toBe(true)
    expect(hasDiff(diffRecords({ a: { name: 'x' } }, { a: { name: 'x' } }))).toBe(false)
  })

  it('describes item changes', () => {
    const report = itemMapReport(
      { 'M/A': { name: 'Old' }, 'M/B': { name: 'Same', art: 'x' } },
      { 'M/A': { name: 'New' }, 'M/B': { name: 'Same', art: 'y' }, 'M/C': { name: 'Hinekora\'s Lock' } },
      ['M/D']
    )
    expect(report).toContain('- Hinekora\'s Lock `M/C`')
    expect(report).toContain('- Old → New `M/A`')
    expect(report).toContain('- Same: new icon path')
    expect(report).toContain('without a name in the RePoE export (1)**\n\n- `M/D`')
    expect(itemMapReport({}, {}, [])).toContain('No changes.')
  })

  it('describes fee changes and shortens long lists', () => {
    expect(goldFeeReport({ a: 100 }, { a: 150, b: 5 })).toMatch(/- b: 5\n[^]*- a: 100 → 150/)
    const many = Object.fromEntries(Array.from({ length: 130 }, (_, index) => [`item${index}`, 1]))
    expect(goldFeeReport({}, many)).toContain('**New (130)**')
    expect(goldFeeReport({}, many)).toContain('- and 30 more')
  })

  it('removes markup, mentions and references from foreign text', () => {
    expect(cleanReportText('<img src=x> @user #12 `a` [x](y)\n**b**')).toBe('img src x user 12 a x (y) b')
    expect(cleanReportText('x'.repeat(500))).toHaveLength(100)
  })
})

describe('GGG changelog', () => {
  it('reads versions and anchors', () => {
    expect(parseGggChangelog(PAGE)).toEqual([{ id: '2-1-1-0', title: 'PoE2 - 1.1.0' }, { id: '3-29-3b', title: '3.29.3b' }])
    expect(known).toContain('3-29-3b')
    expect(known).not.toContain('2-1-1-0')
  })

  it('remembers reported versions through the issue text', () => {
    const entries = parseGggChangelog(PAGE)
    const issue = buildChangelogIssue(entries)
    expect(issue.title).toBe('GGG API changelog: PoE2 - 1.1.0, 3.29.3b')
    expect(issue.labels).toEqual([GGG_CHANGELOG_LABEL])
    expect(issue.body).toContain('(https://www.pathofexile.com/developer/docs/changelog#2-1-1-0)')
    expect([...reportedChangelogIds([null, 'other text', issue.body])]).toEqual(['2-1-1-0', '3-29-3b'])
  })
})
