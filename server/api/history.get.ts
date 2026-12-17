import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import { extractSeriesPoints, extractVolumePoints, readSnapshotMeta, readSnapshots, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { aggregateAveragePoints, aggregateOhlcPoints, resolveAutoResolutionMinutes } from '~~/server/utils/historyAggregate'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import { serverLog } from '~~/server/utils/serverLog'

const MAX_HISTORY_IDS = 100

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

/**
 * Returns locally collected snapshot history for a league+type.
 * Values are converted to the requested target currency at read time so the
 * stored snapshots remain target-agnostic (raw primaryValue rates).
 *
 * Query: league (required), type (default Currency), target (required),
 *        ids (optional comma-separated currency ids to limit payload)
 */
export default defineEventHandler(async (event): Promise<HistoryApiResponse> => {
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  const typeRaw = typeof q.type === 'string' ? q.type : 'Currency'
  const target = typeof q.target === 'string' ? q.target : ''
  const idsRaw = typeof q.ids === 'string' ? q.ids : ''
  const sinceRaw = typeof q.since === 'string' ? Number(q.since) : Number.NaN
  const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? sinceRaw : undefined
  const metaOnly = q.metaOnly === '1' || q.metaOnly === 'true'
  const demoRequested = q.demo === '1' || q.demo === 'true'
  if (demoRequested && !resolveDemoEnabled()) {
    throw createError({ statusCode: 403, statusMessage: 'Demo mode is disabled' })
  }
  const resolutionQuery = typeof q.resolution === 'string' ? q.resolution.trim().toLowerCase() : ''
  const requestedResolution = parseResolution(resolutionQuery)

  if (!league) throw createError({ statusCode: 400, statusMessage: 'Missing league' })
  if (!target) throw createError({ statusCode: 400, statusMessage: 'Missing target' })
  if (!isExchangeType(typeRaw)) throw createError({ statusCode: 400, statusMessage: 'Invalid type' })

  const requestedIds = idsRaw ? Array.from(new Set(idsRaw.split(',').map(s => s.trim()).filter(Boolean))) : []
  if (requestedIds.length > MAX_HISTORY_IDS) {
    throw createError({ statusCode: 400, statusMessage: `Too many ids. Maximum is ${MAX_HISTORY_IDS}.` })
  }
  const startedAt = Date.now()
  serverLog.debug('[api] history request', {
    league,
    type: typeRaw,
    target,
    ids: requestedIds.length,
    demo: demoRequested,
    metaOnly,
    since,
    resolution: requestedResolution
  })
  const demoData = demoRequested
    ? await import('~~/server/utils/demoDb').then(m => m.readDemoHistory(typeRaw, since, metaOnly, requestedIds))
    : null

  const [meta, snapshots] = demoData
    ? [demoData.meta, demoData.snapshots] as const
    : await Promise.all([
        readSnapshotMeta(league, typeRaw),
        metaOnly ? Promise.resolve([]) : readSnapshots(league, typeRaw, since, requestedIds.length ? [...requestedIds, target] : undefined)
      ])
  const ids = requestedIds.length ? requestedIds : null

  let resolutionMinutes: number | null = null
  if (typeof requestedResolution === 'number') {
    resolutionMinutes = requestedResolution
  } else if (requestedResolution === 'auto' && snapshots.length >= 2) {
    const first = Number(snapshots[0]!.t)
    const last = Number(snapshots[snapshots.length - 1]!.t)
    resolutionMinutes = resolveAutoResolutionMinutes(last - first)
  }

  // Determine which ids to return: requested ids, or all seen in snapshots.
  const allIds = ids ?? Array.from(new Set(snapshots.flatMap(s => Object.keys(s.rates))))
  const points: Record<string, { t: number, v: number, o?: number, h?: number, l?: number }[]> = {}
  const volumes: Record<string, { t: number, v: number }[]> = {}
  for (const id of allIds) {
    const raw = extractSeriesPoints(snapshots, id, target)
    points[id] = resolutionMinutes === null ? raw : aggregateOhlcPoints(raw, resolutionMinutes)
    const rawVolumes = extractVolumePoints(snapshots, id)
    volumes[id] = resolutionMinutes === null ? rawVolumes : aggregateAveragePoints(rawVolumes, resolutionMinutes)
  }

  serverLog.debug('[api] history response', {
    league,
    type: typeRaw,
    target,
    demo: demoRequested,
    metaOnly,
    snapshots: meta.count,
    ids: Object.keys(points).length,
    resolutionMinutes,
    durationMs: Date.now() - startedAt
  })

  return {
    league,
    type: typeRaw,
    target,
    points,
    volumes,
    availableFrom: meta.availableFrom,
    availableTo: meta.availableTo,
    snapshotCount: meta.count,
    snapshotIntervalMinutes: demoData?.intervalMinutes ?? resolveSnapshotIntervalMinutes(),
    resolutionMinutes
  }
})

function parseResolution(raw: string): 'raw' | 'auto' | number {
  if (!raw || raw === 'raw') return 'raw'
  if (raw === 'auto') return 'auto'
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed)
  throw createError({ statusCode: 400, statusMessage: 'Invalid resolution. Use raw, auto, or positive minutes.' })
}
