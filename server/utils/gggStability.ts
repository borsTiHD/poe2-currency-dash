import type { GggStabilityResponse } from '~~/shared/types/poe'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { GGG_HOUR_MS } from '~~/shared/utils/gggItemSeries'
import { buildGggStability, GGG_STABILITY_MIN_HOURS, gggStabilitySince } from '~~/shared/utils/gggStability'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes, readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { gggReferenceIndexes, resolveGggPartnerLines } from '~~/server/utils/gggItemLookup'
import { collectGggItemStats } from '~~/server/utils/gggItemStats'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'

export const GGG_STABILITY_LIMIT = 5
const STOCK_HOURS = 24
const CACHE_MAX_LEAGUES = 20

const cache = new Map<string, GggStabilityResponse>()

/** Items of a league that kept their value best in Divine Orbs, from the recorded GGG exchange hours. Cached until the next stored hour. */
export async function readGggStability(league: string, now = Date.now()): Promise<GggStabilityResponse> {
  const empty = (status: GggStabilityResponse['status'], latestHour: number | null = null): GggStabilityResponse =>
    ({ league, status, latestHour, coveredHours: 0, minHours: GGG_STABILITY_MIN_HOURS, ranked: 0, rows: [], references: [] })
  if (!resolveGggExchangeEnabled()) return empty('disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return empty('notRecorded')
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return empty('empty')
  const cached = cache.get(league)
  if (cached && cached.latestHour === latestHour) return cached

  const indexes = await readGggItemIndexes()
  const divine = indexes.get(GGG_REFERENCE_ITEM_IDS.divine)
  const exalted = indexes.get(GGG_REFERENCE_ITEM_IDS.exalted)
  const chaos = indexes.get(GGG_REFERENCE_ITEM_IDS.chaos)
  if (divine === undefined || exalted === undefined || chaos === undefined) return empty('empty', latestHour)

  const hourRows = await readGggHourRows(league, gggStabilitySince(latestHour))
  const { coveredHours, entries, references } = buildGggStability(hourRows, { divine, exalted, chaos }, latestHour)
  const top = entries.slice(0, GGG_STABILITY_LIMIT)
  const metadataIds = new Map([...indexes].map(([metadataId, idx]) => [idx, metadataId]))
  const lines = await resolveGggPartnerLines(league, top.flatMap(entry => metadataIds.get(entry.self) ?? []), now)
  const stockSince = latestHour - (STOCK_HOURS - 1) * GGG_HOUR_MS
  const stats = collectGggItemStats(hourRows.filter(row => row.hour >= stockSince).map(row => row.pairs), gggReferenceIndexes(indexes))

  const response: GggStabilityResponse = {
    ...empty(coveredHours < GGG_STABILITY_MIN_HOURS ? 'tooShort' : 'ok', latestHour),
    coveredHours,
    ranked: entries.length,
    references,
    rows: top.map(({ self, ...entry }) => ({
      ...(lines.get(metadataIds.get(self) ?? '') ?? { name: `#${self}` }),
      ...entry,
      stock: stats.get(self)?.stock ?? null
    }))
  }
  cache.delete(league)
  cache.set(league, response)
  while (cache.size > CACHE_MAX_LEAGUES) cache.delete(cache.keys().next().value as string)
  return response
}

export function resetGggStabilityCacheForTests(): void {
  cache.clear()
}
