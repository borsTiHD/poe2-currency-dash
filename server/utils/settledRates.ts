import type { ExchangeType, SnapshotRecord } from '~~/shared/types/poe'
import { findUnsettledIds, SETTLED_NEIGHBOR_LIMIT, SETTLED_WINDOW_MS } from '~~/shared/utils/settledRates'
import { readHistoryVersion } from '~~/server/utils/historyCache'
import { readRatesAround } from '~~/server/utils/snapshotStore'
import { createKeyedCache } from '~~/server/utils/keyedCache'

const cache = createKeyedCache<string[]>({ max: 500 })

/**
 * Ids whose price in `snapshot` is not backed by the snapshots around it (`findUnsettledIds`). For the latest
 * snapshot only older ones exist. Cached per snapshot until the category gets a new one.
 */
export async function readUnsettledIds(league: string, type: ExchangeType, snapshot: Pick<SnapshotRecord, 't' | 'rates'>): Promise<string[]> {
  const load = async () => findUnsettledIds(snapshot.rates, await readRatesAround(league, type, snapshot.t, SETTLED_WINDOW_MS, SETTLED_NEIGHBOR_LIMIT))
  return await cache.read(JSON.stringify([league, type, snapshot.t]), load, { version: readHistoryVersion(league, type) }) ?? []
}
