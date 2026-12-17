import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import { extractSeriesPoints, readSnapshotMeta, readSnapshots, resolveSnapshotIntervalMinutes } from '~~/server/utils/snapshotStore'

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

  if (!league) throw createError({ statusCode: 400, statusMessage: 'Missing league' })
  if (!target) throw createError({ statusCode: 400, statusMessage: 'Missing target' })
  if (!isExchangeType(typeRaw)) throw createError({ statusCode: 400, statusMessage: 'Invalid type' })

  const [meta, snapshots] = await Promise.all([
    readSnapshotMeta(league, typeRaw),
    metaOnly ? Promise.resolve([]) : readSnapshots(league, typeRaw, since)
  ])
  const ids = idsRaw ? idsRaw.split(',').map(s => s.trim()).filter(Boolean) : null

  // Determine which ids to return: requested ids, or all seen in snapshots.
  const allIds = ids ?? Array.from(new Set(snapshots.flatMap(s => Object.keys(s.rates))))
  const points: Record<string, { t: number, v: number }[]> = {}
  for (const id of allIds) {
    points[id] = extractSeriesPoints(snapshots, id, target)
  }

  return {
    league,
    type: typeRaw,
    target,
    points,
    availableFrom: meta.availableFrom,
    availableTo: meta.availableTo,
    snapshotCount: meta.count,
    snapshotIntervalMinutes: resolveSnapshotIntervalMinutes()
  }
})
