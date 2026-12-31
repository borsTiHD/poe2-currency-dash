import { inArray } from 'drizzle-orm'
import type { ExchangeType, GggItemExchangePartner, GggItemExchangeResponse } from '~~/shared/types/poe'
import { rangeModeToMs, SNAPSHOT_DAY_MS, type RangeMode } from '~~/shared/types/constants'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggDayCursor, readGggHourRows, readGggItemDays } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes, readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { gggReferenceIndexes, resolveGggMetadataId, resolveGggPartnerLines } from '~~/server/utils/gggItemLookup'
import {
  addPartnerTotals,
  GGG_DAY_MS,
  GGG_HOUR_MS,
  itemHourTotals,
  partnerTotalsFromRow,
  utcDayStart,
  type GggPartnerTotals
} from '~~/shared/utils/gggItemSeries'
import { gggItemStatsOf } from '~~/server/utils/gggItemStats'
import { useDb } from '~~/server/utils/db'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveSnapshotRetentionDays } from '~~/server/utils/snapshotStore'
import { createKeyedCache } from '~~/server/utils/keyedCache'

/** Ranges up to this length use the hourly rows; longer ranges the day rollups. */
export const GGG_HOURLY_MAX_RANGE_MS = 7 * GGG_DAY_MS
export const GGG_ITEM_MAX_PARTNERS = 8

const responseCache = createKeyedCache<GggItemExchangeResponse>({ max: 300 })

async function readMetadataIds(indexes: number[]): Promise<Map<number, string>> {
  if (!indexes.length) return new Map()
  const { db, tables: { gggExchangeItems } } = await useDb()
  const rows = await db.select().from(gggExchangeItems).where(inArray(gggExchangeItems.idx, indexes))
  return new Map(rows.map(row => [Number(row.idx), row.metadataId]))
}

interface Accumulated {
  buckets: Map<number, number>
  partners: Map<number, GggPartnerTotals>
}

function addTotals(acc: Accumulated, bucket: number, totals: GggPartnerTotals[]): void {
  let volume = 0
  for (const entry of totals) {
    addPartnerTotals(acc.partners, entry)
    volume += entry.volSelf
  }
  if (volume > 0) acc.buckets.set(bucket, (acc.buckets.get(bucket) ?? 0) + volume)
}

async function collectHourly(league: string, idx: number, since: number): Promise<Accumulated> {
  const acc: Accumulated = { buckets: new Map(), partners: new Map() }
  for (const row of await readGggHourRows(league, Math.floor(since / GGG_HOUR_MS) * GGG_HOUR_MS)) {
    addTotals(acc, row.hour, itemHourTotals(row.pairs, idx))
  }
  return acc
}

async function collectDaily(league: string, idx: number, since: number): Promise<Accumulated> {
  const acc: Accumulated = { buckets: new Map(), partners: new Map() }
  const firstDay = utcDayStart(since)
  for (const row of await readGggItemDays(league, idx, firstDay)) {
    addTotals(acc, row.day, row.partners.map(partnerTotalsFromRow).filter((entry): entry is GggPartnerTotals => entry !== null))
  }
  const cursor = await readGggDayCursor(league)
  const restFrom = cursor === null ? firstDay : Math.max(firstDay, cursor + GGG_DAY_MS)
  for (const row of await readGggHourRows(league, restFrom)) {
    addTotals(acc, utcDayStart(row.hour), itemHourTotals(row.pairs, idx))
  }
  return acc
}

function recentRateOf(totals: GggPartnerTotals | undefined): number | null {
  return totals && totals.volSelf > 0 ? totals.volPartner / totals.volSelf : null
}

type ItemRequest = Pick<GggItemExchangeResponse, 'league' | 'type' | 'id' | 'range'>

function emptyResponse(base: ItemRequest, status: GggItemExchangeResponse['status'], extra: Partial<GggItemExchangeResponse> = {}): GggItemExchangeResponse {
  return { ...base, status, metadataId: null, resolution: 'hour', latestHour: null, volume: [], totalVolume: 0, partners: [], recent: null, ...extra }
}

/**
 * Direct trades of one item on the in-game currency exchange: traded volume per bucket and the
 * partners it was traded against (volume weighted rate and order ratio span). Answers are cached
 * until the next stored exchange hour.
 */
export async function readGggItemExchange(league: string, type: ExchangeType, id: string, range: RangeMode, now = Date.now()): Promise<GggItemExchangeResponse> {
  const base = { league, type, id, range }
  if (!resolveGggExchangeEnabled()) return emptyResponse(base, 'disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return emptyResponse(base, 'notRecorded')
  const metadataId = await resolveGggMetadataId(league, type, id, now)
  if (!metadataId) return emptyResponse(base, 'unmapped')
  const latestHour = await readGggLeagueCursor(league)
  const indexes = await readGggItemIndexes()
  const idx = indexes.get(metadataId) ?? null
  if (latestHour === null || idx === null) return emptyResponse(base, 'empty', { metadataId, latestHour })

  const load = () => calculateItemExchange(base, { metadataId, idx, latestHour, indexes }, now)
  const response = await responseCache.read(`${league}\u0000${idx}\u0000${range}`, load, { version: latestHour })
  return response ? { ...response, type, id } : emptyResponse(base, 'empty', { metadataId, latestHour })
}

async function calculateItemExchange(
  base: ItemRequest,
  { metadataId, idx, latestHour, indexes }: { metadataId: string, idx: number, latestHour: number, indexes: Map<string, number> },
  now: number
): Promise<GggItemExchangeResponse> {
  const { league, range } = base
  const rangeMs = rangeModeToMs(range) ?? resolveSnapshotRetentionDays() * SNAPSHOT_DAY_MS
  const since = latestHour + GGG_HOUR_MS - rangeMs
  const hourly = rangeMs <= GGG_HOURLY_MAX_RANGE_MS
  const acc = hourly ? await collectHourly(league, idx, since) : await collectDaily(league, idx, since)

  const recent = new Map<number, GggPartnerTotals>()
  const recentRows = await readGggHourRows(league, latestHour - 23 * GGG_HOUR_MS)
  for (const row of recentRows) {
    for (const entry of itemHourTotals(row.pairs, idx)) addPartnerTotals(recent, entry)
  }
  const top = [...acc.partners.values()].sort((a, b) => b.volSelf - a.volSelf).slice(0, GGG_ITEM_MAX_PARTNERS)
  const metadataIds = await readMetadataIds(top.map(entry => entry.partner))
  const lines = await resolveGggPartnerLines(league, [...metadataIds.values()], now)
  const partners: GggItemExchangePartner[] = []
  for (const entry of top) {
    const partnerMetadataId = metadataIds.get(entry.partner)
    if (!partnerMetadataId) continue
    const line = lines.get(partnerMetadataId)
    partners.push({
      metadataId: partnerMetadataId,
      name: line?.name ?? partnerMetadataId,
      ...(line?.id ? { id: line.id } : {}),
      ...(line?.type ? { type: line.type } : {}),
      ...(line?.image ? { image: line.image } : {}),
      volumeSelf: entry.volSelf,
      volumePartner: entry.volPartner,
      rate: entry.volPartner / entry.volSelf,
      low: entry.low,
      high: entry.high,
      hours: entry.hours,
      recentRate: recentRateOf(recent.get(entry.partner))
    })
  }
  const volume = [...acc.buckets].sort(([a], [b]) => a - b).map(([t, v]) => ({ t, v }))
  return {
    ...base,
    status: volume.length ? 'ok' : 'empty',
    metadataId,
    resolution: hourly ? 'hour' : 'day',
    latestHour,
    volume,
    totalVolume: volume.reduce((total, bucket) => total + bucket.v, 0),
    partners,
    recent: { ...gggItemStatsOf(recentRows.map(row => row.pairs), gggReferenceIndexes(indexes), idx), coveredHours: recentRows.length }
  }
}

export function resetGggItemExchangeCacheForTests(): void {
  responseCache.clear()
}
