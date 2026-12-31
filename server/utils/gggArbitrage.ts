import type { GggArbitrageCurrency, GggArbitrageResponse, GggArbitrageRow, GggArbitrageWindow } from '~~/shared/types/poe'
import { buildGggArbitrage, gggArbitrageSince } from '~~/shared/utils/gggArbitrage'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { useDb } from '~~/server/utils/db'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { resolveGggPartnerLines } from '~~/server/utils/gggItemLookup'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { createKeyedCache } from '~~/server/utils/keyedCache'

const cache = createKeyedCache<GggArbitrageResponse>({ max: 60 })

async function readIndexes(): Promise<{ byMetadata: Map<string, number>, byIdx: Map<number, string> }> {
  const { db, tables: { gggExchangeItems } } = await useDb()
  const rows = await db.select().from(gggExchangeItems)
  return {
    byMetadata: new Map(rows.map(row => [row.metadataId, Number(row.idx)])),
    byIdx: new Map(rows.map(row => [Number(row.idx), row.metadataId]))
  }
}

/**
 * Experimental: direct rate against a main currency vs. the detour over the other two for the newest
 * window of the recorded GGG exchange hours, with the deviation of the previous windows and the rates of
 * the newest hour alone. Only stored data; the numbers are volume weighted averages, not executable prices.
 */
export async function readGggArbitrage(league: string, base: GggArbitrageCurrency, windowHours: GggArbitrageWindow, now = Date.now()): Promise<GggArbitrageResponse> {
  const empty = (status: GggArbitrageResponse['status'], latestHour: number | null = null): GggArbitrageResponse => ({
    league, status, base, windowHours, latestHour, windowStart: null, windows: 0, reference: null, latestReference: null, mainLegs: {}, statsHours: 0, rows: []
  })
  if (!resolveGggExchangeEnabled()) return empty('disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return empty('notRecorded')
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return empty('empty')
  const key = `${league}\u0000${base}\u0000${windowHours}`
  return await cache.read(key, () => calculateArbitrage(league, base, windowHours, latestHour, now), { version: latestHour }) ?? empty('empty', latestHour)
}

/** Null without a comparable item. */
async function calculateArbitrage(league: string, base: GggArbitrageCurrency, windowHours: GggArbitrageWindow, latestHour: number, now: number): Promise<GggArbitrageResponse | null> {
  const { byMetadata, byIdx } = await readIndexes()
  const exalted = byMetadata.get(GGG_REFERENCE_ITEM_IDS.exalted)
  const divine = byMetadata.get(GGG_REFERENCE_ITEM_IDS.divine)
  const chaos = byMetadata.get(GGG_REFERENCE_ITEM_IDS.chaos)
  if (exalted === undefined || divine === undefined || chaos === undefined) return null
  const hourRows = await readGggHourRows(league, gggArbitrageSince(latestHour, windowHours))
  const result = buildGggArbitrage(hourRows, { exalted, divine, chaos }, base, windowHours, latestHour)
  if (!result) return null

  const lines = await resolveGggPartnerLines(league, [...new Set(result.rows.map(entry => byIdx.get(entry.self)).filter((id): id is string => Boolean(id)))], now)
  const rows = result.rows.flatMap(({ self, ...entry }): GggArbitrageRow[] => {
    const metadataId = byIdx.get(self)
    if (!metadataId) return []
    const line = lines.get(metadataId)
    return [{
      metadataId,
      name: line?.name ?? metadataId,
      ...(line?.id ? { id: line.id } : {}),
      ...(line?.type ? { type: line.type } : {}),
      ...(line?.image ? { image: line.image } : {}),
      ...entry
    }]
  })
  return { league, status: 'ok', ...result, rows }
}

export function resetGggArbitrageCacheForTests(): void {
  cache.clear()
}
