import type { ItemModKind, ParsedItemText } from './itemText'
import type { ItemSearchModel } from './tradeItemSearch'
import { statGroupsOf, type ModMatchResult, type TradeStatIndex, type UnmatchedMod } from './tradeStatMatch'
import { tradeStatKey, type TradeStatGroupKey } from '~~/shared/utils/tradeStats'

/**
 * `otherKind`: GGG lists the text, but not for this kind of mod. `fixedNumber`: only with another number that is
 * part of the text. `unknown`: not in GGG's list.
 */
export type ModProblemReason = 'otherKind' | 'fixedNumber' | 'unknown'

export interface ModProblem extends UnmatchedMod {
  reason: ModProblemReason
  /** Kinds for which GGG lists the text (`otherKind`). */
  listedAs: ItemModKind[]
  /** Most similar texts of GGG's list. */
  similar: string[]
}

const MAX_SIMILAR = 3
const MIN_SIMILARITY = 0.5

const KIND_OF_GROUP: Record<TradeStatGroupKey, ItemModKind> = {
  e: 'explicit',
  i: 'implicit',
  n: 'enchant',
  r: 'rune',
  d: 'desecrated',
  f: 'fractured',
  c: 'crafted',
  s: 'skill',
  l: 'relic'
}

function wordsOf(key: string): Set<string> {
  return new Set(key.split(/[^a-z#%']+/).filter(Boolean))
}

/** Stat texts that share the most words with the mod. */
function similarStats(text: string, index: TradeStatIndex): string[] {
  const words = wordsOf(tradeStatKey(text))
  const best = new Map<string, number>()
  for (const [key, candidates] of index) {
    const other = wordsOf(key)
    const shared = [...words].filter(word => other.has(word)).length
    const similarity = shared / (words.size + other.size - shared)
    if (similarity < MIN_SIMILARITY) continue
    for (const { text: stat } of candidates) best.set(stat, Math.max(best.get(stat) ?? 0, similarity))
  }
  return [...best].sort((a, b) => b[1] - a[1]).slice(0, MAX_SIMILAR).map(([stat]) => stat)
}

export function explainUnmatchedMod(mod: UnmatchedMod, index: TradeStatIndex): ModProblem {
  const listedAs = statGroupsOf(mod.text, index).map(group => KIND_OF_GROUP[group])
  if (listedAs.length) return { ...mod, reason: 'otherKind', listedAs, similar: [] }
  const sameWords = index.get(tradeStatKey(mod.text))
  if (sameWords) return { ...mod, reason: 'fixedNumber', listedAs: [], similar: [...new Set(sameWords.map(candidate => candidate.text))].slice(0, MAX_SIMILAR) }
  return { ...mod, reason: 'unknown', listedAs: [], similar: similarStats(mod.text, index) }
}

export interface ModReportInput {
  item: ParsedItemText
  mods: ModMatchResult
  problems: ModProblem[]
  model: ItemSearchModel
  /** Text as it was pasted. */
  source: string
  appVersion: string
  /** When the stat list was refreshed. */
  listDate: string
}

/** Plain text for a bug report, always in English. */
export function buildModReport({ item, mods, problems, model, source, appVersion, listDate }: ModReportInput): string {
  const line = (text: string) => text.replace(/\n/g, ' / ')
  const section = (title: string, rows: string[]) => rows.length ? ['', `${title} (${rows.length})`, ...rows.map(row => `- ${row}`)] : []
  return [
    `Price check report, app ${appVersion}, modifier list ${listDate}`,
    `Item: ${[item.name, item.baseType ?? 'base type unknown', item.itemClass, item.rarity].filter(Boolean).join(' | ')}`,
    `Category: ${model.category ?? 'unknown'}`,
    ...section('Not recognized', problems.map(problem => [
      `[${problem.kind}] ${line(problem.text)}: ${problem.reason}`,
      problem.listedAs.length ? `listed as ${problem.listedAs.join(', ')}` : '',
      problem.similar.length ? `similar: ${problem.similar.map(line).join(' | ')}` : ''
    ].filter(Boolean).join('; '))),
    ...section('Recognized', mods.matched.map(mod =>
      `[${mod.kind}] ${line(mod.text)} -> ${line(mod.statText)} [${[...mod.ids, ...mod.localIds].join(', ')}]${mod.value === undefined ? '' : ` = ${mod.value}`}`)),
    ...section('Skipped as description', mods.ignored),
    '',
    'Item text',
    source.trim()
  ].join('\n')
}
