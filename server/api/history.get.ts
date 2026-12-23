import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, snapshotBucketMs } from '~~/shared/types/constants'
import { extractSeriesPoints, extractVolumePoints, readSnapshotMeta, readSnapshots, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { aggregateAveragePoints, aggregateOhlcPoints, resolveAutoResolutionMinutes } from '~~/server/utils/historyAggregate'
import { serverLog } from '~~/server/utils/serverLog'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'
import { alignHistorySince, historyCacheKey, readCachedHistory, readHistoryVersion, storeCachedHistory } from '~~/server/utils/historyCache'
import { incCounter } from '~~/server/utils/metrics'

const MAX_HISTORY_IDS = 100
const MAX_PARAM_LENGTH = 200

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

/**
 * Returns locally collected snapshot history for a league+type.
 * Values are converted to the requested target currency at read time so the
 * stored snapshots remain target-agnostic (raw primaryValue rates).
 *
 * Query: league (required), type (default Currency), target (required),
 *        ids (comma-separated currency ids, required unless metaOnly, max 100)
 */
export default defineEventHandler(async (event): Promise<HistoryApiResponse> => {
  const limit = historyRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many history requests. Please slow down.' })
  }
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  const typeRaw = typeof q.type === 'string' ? q.type : 'Currency'
  const target = typeof q.target === 'string' ? q.target : ''
  const idsRaw = typeof q.ids === 'string' ? q.ids : ''
  const sinceRaw = typeof q.since === 'string' ? Number(q.since) : Number.NaN
  const intervalMinutes = resolveSnapshotIntervalMinutes()
  const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? alignHistorySince(sinceRaw, snapshotBucketMs(intervalMinutes)) : undefined
  const metaOnly = q.metaOnly === '1' || q.metaOnly === 'true'
  const resolutionQuery = typeof q.resolution === 'string' ? q.resolution.trim().toLowerCase() : ''
  const requestedResolution = parseResolution(resolutionQuery)

  if (!league) throw createError({ statusCode: 400, statusMessage: 'Missing league' })
  if (!target) throw createError({ statusCode: 400, statusMessage: 'Missing target' })
  if (!isExchangeType(typeRaw)) throw createError({ statusCode: 400, statusMessage: 'Invalid type' })
  if (league.length > MAX_PARAM_LENGTH || target.length > MAX_PARAM_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid league or target' })
  }

  const requestedIds = idsRaw ? Array.from(new Set(idsRaw.split(',').map(s => s.trim()).filter(Boolean))) : []
  if (!metaOnly && requestedIds.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Missing ids' })
  }
  if (requestedIds.length > MAX_HISTORY_IDS) {
    throw createError({ statusCode: 400, statusMessage: `Too many ids. Maximum is ${MAX_HISTORY_IDS}.` })
  }
  if (requestedIds.some(id => id.length > MAX_PARAM_LENGTH)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id' })
  }
  const cacheKey = historyCacheKey({ league, type: typeRaw, target, ids: requestedIds, since, metaOnly, resolution: requestedResolution, intervalMinutes })
  const cacheVersion = readHistoryVersion(league, typeRaw)
  const cached = readCachedHistory(cacheKey, cacheVersion)
  incCounter('poe2_dash_history_cache_total', { result: cached ? 'hit' : 'miss' })
  if (cached) return cached

  const startedAt = Date.now()
  serverLog.debug('[api] history request', {
    league,
    type: typeRaw,
    target,
    ids: requestedIds.length,
    metaOnly,
    since,
    resolution: requestedResolution
  })
  const [meta, snapshots] = await Promise.all([
    readSnapshotMeta(league, typeRaw),
    metaOnly ? Promise.resolve([]) : readSnapshots(league, typeRaw, since, [...requestedIds, target])
  ])

  let resolutionMinutes: number | null = null
  if (typeof requestedResolution === 'number') {
    resolutionMinutes = requestedResolution
  } else if (requestedResolution === 'auto' && snapshots.length >= 2) {
    const first = Number(snapshots[0]!.t)
    const last = Number(snapshots[snapshots.length - 1]!.t)
    resolutionMinutes = resolveAutoResolutionMinutes(last - first)
  }

  const points: Record<string, { t: number, v: number, o?: number, h?: number, l?: number }[]> = {}
  const volumes: Record<string, { t: number, v: number }[]> = {}
  for (const id of requestedIds) {
    const raw = extractSeriesPoints(snapshots, id, target)
    points[id] = resolutionMinutes === null ? raw : aggregateOhlcPoints(raw, resolutionMinutes)
    const rawVolumes = extractVolumePoints(snapshots, id)
    volumes[id] = resolutionMinutes === null ? rawVolumes : aggregateAveragePoints(rawVolumes, resolutionMinutes)
  }

  serverLog.debug('[api] history response', {
    league,
    type: typeRaw,
    target,
    metaOnly,
    snapshots: meta.count,
    ids: Object.keys(points).length,
    resolutionMinutes,
    durationMs: Date.now() - startedAt
  })

  const response: HistoryApiResponse = {
    league,
    type: typeRaw,
    target,
    points,
    volumes,
    availableFrom: meta.availableFrom,
    availableTo: meta.availableTo,
    snapshotCount: meta.count,
    calculatedCount: meta.calculated,
    snapshotIntervalMinutes: intervalMinutes,
    resolutionMinutes
  }
  storeCachedHistory(cacheKey, cacheVersion, response)
  return response
})

function parseResolution(raw: string): 'raw' | 'auto' | number {
  if (!raw || raw === 'raw') return 'raw'
  if (raw === 'auto') return 'auto'
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed)
  throw createError({ statusCode: 400, statusMessage: 'Invalid resolution. Use raw, auto, or positive minutes.' })
}
