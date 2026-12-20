import type { GggVolumesResponse } from '~~/shared/types/poe'
import { useDb } from '~~/server/utils/db'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { readGggCatalogMatches } from '~~/server/utils/gggItemLookup'
import { GGG_HOUR_MS, gggPairSides } from '~~/server/utils/gggItemSeries'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'

export const GGG_VOLUME_WINDOW_HOURS = 24
const CACHE_MAX_LEAGUES = 20

const cache = new Map<string, GggVolumesResponse>()

/** Traded units per exchange item index over the given hours (sum over all partners). */
export function sumGggItemVolumes(hours: Iterable<number[][]>): Map<number, number> {
  const out = new Map<number, number>()
  for (const pairs of hours) {
    for (const row of pairs) {
      for (const side of gggPairSides(row)) out.set(side.self, (out.get(side.self) ?? 0) + side.volSelf)
    }
  }
  return out
}

async function readItemIndexes(): Promise<Map<string, number>> {
  const { db, tables: { gggExchangeItems } } = await useDb()
  const rows = await db.select().from(gggExchangeItems)
  return new Map(rows.map(row => [row.metadataId, Number(row.idx)]))
}

/**
 * GGG exchange volume of the last 24 stored hours for every cataloged line of a league that has an
 * exchange item, keyed `type:id`, for market wide views (table column, map tile size). Cached until
 * the next stored hour.
 */
export async function readGggLeagueVolumes(league: string, now = Date.now()): Promise<GggVolumesResponse> {
  const empty = (status: GggVolumesResponse['status'], latestHour: number | null = null): GggVolumesResponse =>
    ({ league, status, latestHour, hours: GGG_VOLUME_WINDOW_HOURS, units: {} })
  if (!resolveGggExchangeEnabled()) return empty('disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return empty('notRecorded')
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return empty('empty')
  const cached = cache.get(league)
  if (cached && cached.latestHour === latestHour) return cached

  const rows = await readGggHourRows(league, latestHour - (GGG_VOLUME_WINDOW_HOURS - 1) * GGG_HOUR_MS)
  const volumes = sumGggItemVolumes(rows.map(row => row.pairs))
  const indexes = await readItemIndexes()
  const units: Record<string, number> = {}
  for (const match of await readGggCatalogMatches(league, now)) {
    const idx = indexes.get(match.metadataId)
    const value = idx === undefined ? undefined : volumes.get(idx)
    if (value && value > 0) units[`${match.type}:${match.id}`] = value
  }
  const response: GggVolumesResponse = { ...empty(Object.keys(units).length ? 'ok' : 'empty', latestHour), units }
  cache.delete(league)
  cache.set(league, response)
  while (cache.size > CACHE_MAX_LEAGUES) cache.delete(cache.keys().next().value as string)
  return response
}

export function resetGggVolumesCacheForTests(): void {
  cache.clear()
}
