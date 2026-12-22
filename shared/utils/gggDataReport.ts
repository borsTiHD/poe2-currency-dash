import type { GggItemEntry } from './gggItems.ts'

const MAX_REPORT_ROWS = 100
const MAX_TEXT_LENGTH = 100

export interface RecordDiff {
  added: string[]
  changed: string[]
  removed: string[]
}

/** Compares two records by key and value; timestamps and sources of the files are left out on purpose. */
export function diffRecords<T>(previous: Record<string, T>, next: Record<string, T>): RecordDiff {
  const same = (a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)
  return {
    added: Object.keys(next).filter(key => !Object.hasOwn(previous, key)).sort(),
    changed: Object.keys(next).filter(key => Object.hasOwn(previous, key) && !same(previous[key] as T, next[key] as T)).sort(),
    removed: Object.keys(previous).filter(key => !Object.hasOwn(next, key)).sort()
  }
}

export function hasDiff(diff: RecordDiff): boolean {
  return diff.added.length + diff.changed.length + diff.removed.length > 0
}

/** Text from other sites for a pull request or issue: no Markdown, HTML, mentions or issue references. */
export function cleanReportText(value: string): string {
  return value.replace(/[^\p{L}\p{N} '.,:()/-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT_LENGTH)
}

function section(title: string, rows: string[]): string[] {
  if (!rows.length) return []
  const rest = rows.length - MAX_REPORT_ROWS
  return [`**${title} (${rows.length})**`, '', ...rows.slice(0, MAX_REPORT_ROWS).map(row => `- ${row}`), ...(rest > 0 ? [`- and ${rest} more`] : []), '']
}

export function itemMapReport(previous: Record<string, GggItemEntry>, next: Record<string, GggItemEntry>, unnamed: string[]): string {
  const diff = diffRecords(previous, next)
  const id = (key: string) => `\`${cleanReportText(key)}\``
  const changed = diff.changed.map((key) => {
    const [before, after] = [previous[key]!, next[key]!]
    return before.name === after.name
      ? `${cleanReportText(after.name)}: new icon path`
      : `${cleanReportText(before.name)} → ${cleanReportText(after.name)} ${id(key)}`
  })
  return [
    '### Item map',
    '',
    ...(hasDiff(diff) ? [] : ['No changes.', '']),
    ...section('New', diff.added.map(key => `${cleanReportText(next[key]!.name)} ${id(key)}`)),
    ...section('Changed', changed),
    ...section('Removed', diff.removed.map(id)),
    ...section('Traded, but without a name in the RePoE export', unnamed.map(id))
  ].join('\n')
}

export function goldFeeReport(previous: Record<string, number>, next: Record<string, number>): string {
  const diff = diffRecords(previous, next)
  return [
    '### Gold fees',
    '',
    ...(hasDiff(diff) ? [] : ['No changes.', '']),
    ...section('New', diff.added.map(key => `${cleanReportText(key)}: ${next[key]}`)),
    ...section('Changed', diff.changed.map(key => `${cleanReportText(key)}: ${previous[key]} → ${next[key]}`)),
    ...section('Removed', diff.removed.map(cleanReportText))
  ].join('\n')
}
