import type { GggItemCoverage } from '~~/shared/types/poe'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes, readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { gggItemName, readGggCatalogMatches } from '~~/server/utils/gggItemLookup'
import { GGG_HOUR_MS } from '~~/server/utils/gggItemSeries'

export const GGG_COVERAGE_WINDOW_HOURS = 24
/** Listed items per reason in the server info; the counts are always complete. */
export const GGG_COVERAGE_MAX_LISTED = 50
const CACHE_TTL_MS = 10 * 60_000
const CACHE_MAX_LEAGUES = 20

const cache = new Map<string, { at: number, coverage: GggItemCoverage }>()

/**
 * How many of the items traded in the last stored hours have a price line. `unknown` ids are missing
 * in `gggItems.json` (`pnpm ggg:item-map` helps), `withoutLine` items are known there but have no
 * cataloged line in the recorded categories.
 */
export async function readGggItemCoverage(league: string, now = Date.now()): Promise<GggItemCoverage | null> {
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return null
  const cached = cache.get(league)
  if (cached && cached.coverage.latestHour === latestHour && now - cached.at < CACHE_TTL_MS) return cached.coverage

  const traded = new Set<number>()
  for (const { pairs } of await readGggHourRows(league, latestHour - (GGG_COVERAGE_WINDOW_HOURS - 1) * GGG_HOUR_MS)) {
    for (const [a, b, volA, volB] of pairs) {
      if (a === undefined || b === undefined || !volA || !volB) continue
      traded.add(a)
      traded.add(b)
    }
  }
  const matched = new Set((await readGggCatalogMatches(league, now)).map(match => match.metadataId))
  const unknown: string[] = []
  const withoutLine: string[] = []
  let matchedCount = 0
  for (const [metadataId, idx] of await readGggItemIndexes()) {
    if (!traded.has(idx)) continue
    if (matched.has(metadataId)) {
      matchedCount++
      continue
    }
    const name = gggItemName(metadataId)
    if (name === null) unknown.push(metadataId)
    else withoutLine.push(name)
  }
  const coverage: GggItemCoverage = {
    league,
    latestHour,
    hours: GGG_COVERAGE_WINDOW_HOURS,
    traded: matchedCount + unknown.length + withoutLine.length,
    matched: matchedCount,
    unknownCount: unknown.length,
    unknown: unknown.sort().slice(0, GGG_COVERAGE_MAX_LISTED),
    withoutLineCount: withoutLine.length,
    withoutLine: withoutLine.sort().slice(0, GGG_COVERAGE_MAX_LISTED)
  }
  cache.delete(league)
  cache.set(league, { at: now, coverage })
  while (cache.size > CACHE_MAX_LEAGUES) cache.delete(cache.keys().next().value as string)
  return coverage
}

export function resetGggItemCoverageForTests(): void {
  cache.clear()
}
