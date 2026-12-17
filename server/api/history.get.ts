import type { ExchangeType, HistoryApiResponse, SnapshotRecord } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, SNAPSHOT_DAY_MS, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_ID_SET } from '~~/shared/utils/typicalCurrencies'
import { extractSeriesPoints, extractVolumePoints, readSnapshotMeta, readSnapshots, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'
import { aggregateAveragePoints, aggregateOhlcPoints, resolveAutoResolutionMinutes } from '~~/server/utils/historyAggregate'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import { resolveTradeItemIntervalMinutes } from '~~/server/utils/tradeConfig'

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

  const requestedIds = idsRaw ? idsRaw.split(',').map(s => s.trim()).filter(Boolean) : []
  const demoData = demoRequested
    ? await import('~~/server/utils/demoDb').then(m => m.readDemoHistory(typeRaw, since, metaOnly, requestedIds))
    : null

  const [meta, initialSnapshots] = demoData
    ? [demoData.meta, demoData.snapshots] as const
    : await Promise.all([
        readSnapshotMeta(league, typeRaw),
        metaOnly ? Promise.resolve([]) : readSnapshots(league, typeRaw, since)
      ])
  let snapshots = initialSnapshots
  if (
    !demoData
    && !metaOnly
    && typeRaw !== 'Currency'
    && TYPICAL_CURRENCY_ID_SET.has(target)
    && snapshots.some(s => !(typeof s.rates[target] === 'number' && Number.isFinite(s.rates[target]) && s.rates[target] > 0))
  ) {
    const referenceSnapshots = await readSnapshots(league, 'Currency', since)
    snapshots = attachMissingReferenceRates(snapshots, referenceSnapshots, target)
  }
  const ids = idsRaw ? idsRaw.split(',').map(s => s.trim()).filter(Boolean) : null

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

  return {
    league,
    type: typeRaw,
    target,
    points,
    volumes,
    availableFrom: meta.availableFrom,
    availableTo: meta.availableTo,
    snapshotCount: meta.count,
    snapshotIntervalMinutes: demoData?.intervalMinutes
      ?? (typeRaw === TRACKED_ITEMS_TYPE ? resolveTradeItemIntervalMinutes() : resolveSnapshotIntervalMinutes()),
    resolutionMinutes
  }
})

function attachMissingReferenceRates(
  categorySnapshots: SnapshotRecord[],
  referenceSnapshots: SnapshotRecord[],
  targetId: string
): SnapshotRecord[] {
  const refPoints: Array<{ t: number, v: number }> = []
  for (const snap of referenceSnapshots) {
    const value = snap.rates[targetId]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      refPoints.push({ t: snap.t, v: value })
    }
  }
  if (!refPoints.length) return categorySnapshots

  let refIndex = 0
  return categorySnapshots.map((snap) => {
    const existing = snap.rates[targetId]
    if (typeof existing === 'number' && Number.isFinite(existing) && existing > 0) return snap
    while (
      refIndex + 1 < refPoints.length
      && Math.abs(refPoints[refIndex + 1]!.t - snap.t) <= Math.abs(refPoints[refIndex]!.t - snap.t)
    ) {
      refIndex++
    }
    const ref = refPoints[refIndex]
    if (!ref || Math.abs(ref.t - snap.t) > SNAPSHOT_DAY_MS) return snap
    return { ...snap, rates: { ...snap.rates, [targetId]: ref.v } }
  })
}

function parseResolution(raw: string): 'raw' | 'auto' | number {
  if (!raw || raw === 'raw') return 'raw'
  if (raw === 'auto') return 'auto'
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed)
  throw createError({ statusCode: 400, statusMessage: 'Invalid resolution. Use raw, auto, or positive minutes.' })
}
