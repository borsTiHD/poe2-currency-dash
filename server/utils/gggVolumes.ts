import type { GggItemStats, GggVolumesResponse } from '~~/shared/types/poe'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes, readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { gggReferenceIndexes, readGggCatalogMatches } from '~~/server/utils/gggItemLookup'
import { GGG_HOUR_MS, gggPairSides } from '~~/shared/utils/gggItemSeries'
import { collectGggItemStats } from '~~/server/utils/gggItemStats'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { createKeyedCache } from '~~/server/utils/keyedCache'

export const GGG_VOLUME_WINDOW_HOURS = 24
const cache = createKeyedCache<GggVolumesResponse>({ max: 20 })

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

function emptyVolumes(league: string, status: GggVolumesResponse['status'], latestHour: number | null): GggVolumesResponse {
  return { league, status, latestHour, hours: GGG_VOLUME_WINDOW_HOURS, coveredHours: 0, units: {}, stats: {} }
}

/**
 * GGG exchange volume, supply and rate swing of the last 24 stored hours for every cataloged line of a league that has an
 * exchange item, keyed `type:id`, for market wide views (table columns, map tile size, liquidity filter). Cached until
 * the next stored hour.
 */
export async function readGggLeagueVolumes(league: string, now = Date.now()): Promise<GggVolumesResponse> {
  const empty = (status: GggVolumesResponse['status'], latestHour: number | null = null) => emptyVolumes(league, status, latestHour)
  if (!resolveGggExchangeEnabled()) return empty('disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return empty('notRecorded')
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return empty('empty')
  return await cache.read(league, () => calculateVolumes(league, latestHour, now), { version: latestHour }) ?? empty('empty', latestHour)
}

async function calculateVolumes(league: string, latestHour: number, now: number): Promise<GggVolumesResponse> {
  const rows = await readGggHourRows(league, latestHour - (GGG_VOLUME_WINDOW_HOURS - 1) * GGG_HOUR_MS)
  const volumes = sumGggItemVolumes(rows.map(row => row.pairs))
  const indexes = await readGggItemIndexes()
  const itemStats = collectGggItemStats(rows.map(row => row.pairs), gggReferenceIndexes(indexes))
  const units: Record<string, number> = {}
  const stats: Record<string, GggItemStats> = {}
  for (const match of await readGggCatalogMatches(league, now)) {
    const idx = indexes.get(match.metadataId)
    if (idx === undefined) continue
    const key = `${match.type}:${match.id}`
    const value = volumes.get(idx)
    if (value && value > 0) units[key] = value
    const entry = itemStats.get(idx)
    if (entry) stats[key] = entry
  }
  return { ...emptyVolumes(league, Object.keys(units).length ? 'ok' : 'empty', latestHour), coveredHours: rows.length, units, stats }
}

export function resetGggVolumesCacheForTests(): void {
  cache.clear()
}
