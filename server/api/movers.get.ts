import type { MoversApiResponse, MoversSnapshot, SnapshotRecord } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, isChangeRangeMode, rangeModeToMs } from '~~/shared/types/constants'
import { readLatestSnapshot } from '~~/server/utils/snapshotStore'
import { readUnsettledIds } from '~~/server/utils/settledRates'
import { readRangeStartSnapshot } from '~~/server/utils/rangeStart'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { resolveClientIp } from '~~/server/utils/trustProxy'
import { serverLog } from '~~/server/utils/serverLog'

const MAX_PARAM_LENGTH = 200

/**
 * Returns the first snapshot inside the requested range (for short ranges with
 * no older snapshot inside, the one just before; see `readRangeStartSnapshot`)
 * and the latest snapshot of a league+type (raw primaryValue rates of all ids). The client converts both
 * into the selected target currency and ranks the strongest movers. `unsettled`
 * names the ids whose price in one of the two snapshots is not backed by its
 * neighbours (`readUnsettledIds`). Shares the per-client budget of /api/history.
 *
 * Query: league (required), type (default Currency), range (1h|6h|24h|3d|7d|30d|90d|all, default 24h)
 */
export default defineEventHandler(async (event): Promise<MoversApiResponse> => {
  const limit = historyRateLimiter.hit(resolveClientIp(event))
  if (!limit.ok) {
    setResponseHeader(event, 'Retry-After', Math.max(1, Math.ceil(limit.retryAfterMs / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many history requests. Please slow down.' })
  }
  const q = getQuery(event)
  const league = typeof q.league === 'string' ? q.league : ''
  const type = typeof q.type === 'string' ? q.type : 'Currency'
  const range = typeof q.range === 'string' ? q.range : '24h'

  if (!league || league.length > MAX_PARAM_LENGTH) throw createError({ statusCode: 400, statusMessage: 'Missing or invalid league' })
  if (!(EXCHANGE_TYPES as string[]).includes(type)) throw createError({ statusCode: 400, statusMessage: 'Invalid type' })
  if (!isChangeRangeMode(range)) throw createError({ statusCode: 400, statusMessage: 'Invalid range' })
  const exchangeType = type as MoversApiResponse['type']

  const rangeMs = rangeModeToMs(range)
  const since = rangeMs === null ? undefined : Date.now() - rangeMs
  const latest = await readLatestSnapshot(league, exchangeType)
  const first = await readRangeStartSnapshot(league, exchangeType, since, latest)
  const hasRange = Boolean(first && latest && latest.t > first.t)

  serverLog.debug('[api] movers', { league, type, range, start: first?.t, end: latest?.t })

  return {
    league,
    type: exchangeType,
    range,
    start: hasRange ? toMoversSnapshot(first!) : null,
    end: hasRange ? toMoversSnapshot(latest!) : null,
    unsettled: {
      start: hasRange ? await readUnsettledIds(league, exchangeType, first!) : [],
      end: hasRange ? await readUnsettledIds(league, exchangeType, latest!) : []
    }
  }
})

function toMoversSnapshot(record: SnapshotRecord): MoversSnapshot {
  return { t: record.t, rates: record.rates }
}
