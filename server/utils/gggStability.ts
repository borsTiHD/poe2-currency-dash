import type { GggDropsResponse, GggStabilityResponse } from '~~/shared/types/poe'
import { GGG_REFERENCE_ITEM_IDS } from '~~/shared/utils/gggItems'
import { GGG_HOUR_MS, type GggHourRow } from '~~/shared/utils/gggItemSeries'
import { buildGggStability, GGG_STABILITY_MIN_HOURS, gggStabilitySince, type GggStabilityResult } from '~~/shared/utils/gggStability'
import { resolveGggExchangeEnabled } from '~~/server/utils/gggExchange'
import { readGggHourRows } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes, readGggLeagueCursor } from '~~/server/utils/gggExchangeStore'
import { gggReferenceIndexes, readGggCatalogMatches, resolveGggPartnerLines } from '~~/server/utils/gggItemLookup'
import { collectGggItemStats } from '~~/server/utils/gggItemStats'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { createKeyedCache } from '~~/server/utils/keyedCache'

export const GGG_STABILITY_LIMIT = 5
const STOCK_HOURS = 24

interface Evaluated {
  latestHour: number
  indexes: Map<string, number>
  hourRows: GggHourRow[]
  result: GggStabilityResult
}

interface LeagueResponses {
  stability: GggStabilityResponse
  drops: GggDropsResponse
}

const cache = createKeyedCache<LeagueResponses>({ max: 20 })

function emptyStability(league: string, status: GggStabilityResponse['status'], latestHour: number | null = null): GggStabilityResponse {
  return { league, status, latestHour, coveredHours: 0, minHours: GGG_STABILITY_MIN_HOURS, ranked: 0, rows: [], references: [] }
}

function without(league: string, status: GggStabilityResponse['status'], latestHour: number | null = null): LeagueResponses {
  return { stability: emptyStability(league, status, latestHour), drops: { league, status, latestHour, drops: {} } }
}

async function buildStability(league: string, { latestHour, indexes, hourRows, result }: Evaluated, now: number): Promise<GggStabilityResponse> {
  const { coveredHours, entries, references } = result
  const top = entries.slice(0, GGG_STABILITY_LIMIT)
  const metadataIds = new Map([...indexes].map(([metadataId, idx]) => [idx, metadataId]))
  const lines = await resolveGggPartnerLines(league, top.flatMap(entry => metadataIds.get(entry.self) ?? []), now)
  const stockSince = latestHour - (STOCK_HOURS - 1) * GGG_HOUR_MS
  const stats = collectGggItemStats(hourRows.filter(row => row.hour >= stockSince).map(row => row.pairs), gggReferenceIndexes(indexes))
  return {
    ...emptyStability(league, coveredHours < GGG_STABILITY_MIN_HOURS ? 'tooShort' : 'ok', latestHour),
    coveredHours,
    ranked: entries.length,
    references,
    rows: top.map(({ self, ...entry }) => ({
      ...(lines.get(metadataIds.get(self) ?? '') ?? { name: `#${self}` }),
      ...entry,
      stock: stats.get(self)?.stock ?? null
    }))
  }
}

/**
 * Only the items that pass the filters of the ranking: in a check against recorded hours items far below their
 * high tended to fall further when they had a high turnover, but to recover when they had a low one.
 */
async function buildDrops(league: string, { latestHour, indexes, result }: Evaluated, now: number): Promise<GggDropsResponse> {
  const { coveredHours, entries, references } = result
  if (coveredHours < GGG_STABILITY_MIN_HOURS) return { league, status: 'tooShort', latestHour, drops: {} }
  const belowHigh = new Map(entries.map(entry => [entry.self, entry.belowHigh]))
  const drops: Record<string, number> = {}
  for (const match of await readGggCatalogMatches(league, now)) {
    const idx = indexes.get(match.metadataId)
    const value = idx === undefined ? undefined : belowHigh.get(idx)
    if (value !== undefined) drops[`${match.type}:${match.id}`] = value
  }
  for (const entry of references) {
    // Divine is the measure itself, so it cannot fall.
    drops[`Currency:${entry.id}`] = entry.against === 'divine' ? entry.belowHigh : 0
  }
  return { league, status: 'ok', latestHour, drops }
}

/** Evaluates the recorded GGG exchange hours of a league once per stored hour for both responses below. */
async function readLeague(league: string, now: number): Promise<LeagueResponses> {
  if (!resolveGggExchangeEnabled()) return without(league, 'disabled')
  const recorded = await resolveRecordedLeagues()
  if (recorded && !recorded.includes(league)) return without(league, 'notRecorded')
  const latestHour = await readGggLeagueCursor(league)
  if (latestHour === null) return without(league, 'empty')
  return await cache.read(league, () => evaluateLeague(league, latestHour, now), { version: latestHour }) ?? without(league, 'empty', latestHour)
}

/** Null while one of the main currencies was never traded. */
async function evaluateLeague(league: string, latestHour: number, now: number): Promise<LeagueResponses | null> {
  const indexes = await readGggItemIndexes()
  const divine = indexes.get(GGG_REFERENCE_ITEM_IDS.divine)
  const exalted = indexes.get(GGG_REFERENCE_ITEM_IDS.exalted)
  const chaos = indexes.get(GGG_REFERENCE_ITEM_IDS.chaos)
  if (divine === undefined || exalted === undefined || chaos === undefined) return null

  const hourRows = await readGggHourRows(league, gggStabilitySince(latestHour))
  const evaluated: Evaluated = { latestHour, indexes, hourRows, result: buildGggStability(hourRows, { divine, exalted, chaos }, latestHour) }
  return {
    stability: await buildStability(league, evaluated, now),
    drops: await buildDrops(league, evaluated, now)
  }
}

/** Items of a league that kept their value best in Divine Orbs, from the recorded GGG exchange hours. */
export async function readGggStability(league: string, now = Date.now()): Promise<GggStabilityResponse> {
  return (await readLeague(league, now)).stability
}

/** How far the regularly traded items of a league are below their high of the last three days, in Divine Orbs. */
export async function readGggDrops(league: string, now = Date.now()): Promise<GggDropsResponse> {
  return (await readLeague(league, now)).drops
}

export function resetGggStabilityCacheForTests(): void {
  cache.clear()
}
