import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GggDropsResponse, GggStabilityResponse } from '~~/shared/types/poe'
import { clearDatabase } from './helpers/database'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: 'poe.ninja', fetchLeagues: async () => [{ id: 'Rise', name: 'Rise' }] })
}))
vi.mock('~~/server/utils/providers/poe2scout', async importOriginal => ({
  ...await importOriginal<typeof import('~~/server/utils/providers/poe2scout')>(),
  fetchCurrentLeagueNames: async () => ['Rise']
}))

const db = useTempDatabase('ggg-stability')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 },
  public: { appVersion: '1.2.3' }
}
let query: Record<string, unknown> = {}
installNitroGlobals(runtime, () => query)

const { buildGggStability, GGG_STABILITY_MIN_HOURS, GGG_STABILITY_WINDOW_HOURS, stabilityMetrics } = await import('~~/shared/utils/gggStability')
const { readGggStability, resetGggStabilityCacheForTests } = await import('~~/server/utils/gggStability')
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { resetGggItemLookupForTests } = await import('~~/server/utils/gggItemLookup')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')
const { GGG_REFERENCE_ITEM_IDS } = await import('~~/shared/utils/gggItems')
const handler = (await import('~~/server/api/ggg-exchange/stability.get')).default as unknown as (event: unknown) => Promise<GggStabilityResponse>

const dropsHandler = (await import('~~/server/api/ggg-exchange/drops.get')).default as unknown as (event: unknown) => Promise<GggDropsResponse>

const HOUR_MS = 3_600_000
const LAST_HOUR = Date.UTC(2026, 11, 20, 12)
const REFS = { exalted: 1, divine: 2, chaos: 3 }
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'

/** `price` partner units per unit of `self`. */
function trade(self: number, partner: number, units: number, price: number, stock = 0): number[] {
  return [self, partner, units, units * price, 1, 1, 1, 1, stock, 0, stock, 0]
}

function hoursOf(count: number, pairs: (index: number) => number[][]) {
  return Array.from({ length: count }, (_, index) => ({ hour: LAST_HOUR - (count - 1 - index) * HOUR_MS, pairs: pairs(index) }))
}

afterAll(() => db.cleanup())

describe('stabilityMetrics', () => {
  it('measures the largest fall from a high, the worst 24 hours and the change', () => {
    const metrics = stabilityMetrics([100, 200, 190, 180, 170, 160, 150, 140, 220])!
    expect(metrics.drawdown).toBeCloseTo(30)
    expect(metrics.worstDay).toBeCloseTo(30)
    expect(metrics.change).toBeCloseTo(120)
    expect(metrics.belowHigh).toBeCloseTo(0)
  })

  it('measures the distance from a high that held, not from a single spike', () => {
    expect(stabilityMetrics([100, 200, 210, 50, 80])!.belowHigh).toBeCloseTo(60)
    expect(stabilityMetrics([3, 3, 2000, 3, 3])!.belowHigh).toBeCloseTo(0)
    expect(stabilityMetrics([1, 2, 3])!.belowHigh).toBe(0)
  })

  it('skips gaps and needs two prices', () => {
    expect(stabilityMetrics([null, 10, null, 5])!.drawdown).toBeCloseTo(50)
    expect(stabilityMetrics([null, 10])).toBeNull()
    expect(stabilityMetrics([])).toBeNull()
  })
})

describe('buildGggStability', () => {
  const divineRate = (index: number) => 100 + index * 5
  const base = (index: number) => [trade(2, 1, 10, divineRate(index)), trade(3, 2, 100, 0.05)]

  it('measures in Divine, so an item stable in Exalted loses value', () => {
    const { entries, references, coveredHours } = buildGggStability(hoursOf(72, index => [
      ...base(index),
      trade(10, 1, 1000, 10),
      trade(11, 2, 1000, 0.1)
    ]), REFS, LAST_HOUR)
    expect(coveredHours).toBe(72)
    expect(entries.map(entry => entry.self)).toEqual([11])
    expect(entries[0]).toMatchObject({ self: 11, drawdown: 0, change: 0 })
    expect(entries[0]!.prices).toHaveLength(18)
    expect(entries[0]!.turnover).toBeCloseTo(2400)
    const exalted = references.find(entry => entry.id === 'exalted')!
    expect(exalted.against).toBe('divine')
    expect(exalted.drawdown).toBeGreaterThan(70)
    expect(exalted.price).toBeCloseTo((1 / divineRate(69) + 1 / divineRate(70)) / 2, 8)
    expect(references.find(entry => entry.id === 'divine')).toMatchObject({ against: 'chaos', drawdown: 0, price: 20 })
  })

  it('combines pairs with several main currencies and ignores a single odd hour', () => {
    const { entries } = buildGggStability(hoursOf(72, index => [
      trade(2, 1, 10, 100),
      trade(3, 2, 100, 0.05),
      trade(10, 1, 1000, index === 30 ? 1 : 10),
      trade(10, 3, 1000, 2)
    ]), REFS, LAST_HOUR)
    expect(entries).toHaveLength(1)
    expect(entries[0]!.price).toBeCloseTo(0.1)
    expect(entries[0]!.drawdown).toBeCloseTo(0)
  })

  it('leaves out rarely traded items, low turnover and the main currencies', () => {
    const { entries } = buildGggStability(hoursOf(72, index => [
      trade(2, 1, 10, 100),
      trade(3, 2, 100, 0.05),
      trade(10, 2, 500, 1),
      trade(11, 2, 400, 1),
      trade(12, 2, 2, 1),
      trade(13, 2, 1, 1),
      ...(index % 4 ? [trade(14, 2, 9000, 1)] : [])
    ]), REFS, LAST_HOUR)
    expect(entries.map(entry => entry.self)).toEqual([10, 11])
  })

  it('needs enough hours and ignores those outside the window or without a Divine rate', () => {
    const short = buildGggStability(hoursOf(GGG_STABILITY_MIN_HOURS - 1, base), REFS, LAST_HOUR)
    expect(short).toEqual({ coveredHours: GGG_STABILITY_MIN_HOURS - 1, entries: [], references: [] })
    expect(buildGggStability(hoursOf(100, base), REFS, LAST_HOUR).coveredHours).toBe(GGG_STABILITY_WINDOW_HOURS)
    expect(buildGggStability(hoursOf(72, index => index < 5 ? [trade(10, 1, 1, 1)] : base(index)), REFS, LAST_HOUR).coveredHours).toBe(67)
  })
})

describe('/api/ggg-exchange/stability', () => {
  beforeEach(async () => {
    resetGggStabilityCacheForTests()
    resetGggItemLookupForTests()
    runtime.gggExchange.enabled = true
    query = { league: 'Rise' }
    await clearDatabase()
  })

  async function store(count: number, annulPrice: (index: number) => number = () => 0.5) {
    const { divine, exalted, chaos } = GGG_REFERENCE_ITEM_IDS
    const index = await ensureGggItemIndexes([ANNUL, exalted, divine, chaos])
    const at = (id: string) => index.get(id)!
    for (const { hour, pairs } of hoursOf(count, index => [
      trade(at(divine), at(exalted), 10, 100),
      trade(at(chaos), at(divine), 100, 0.05),
      trade(at(ANNUL), at(divine), 100, annulPrice(index), 40)
    ])) await storeGggExchangeHour('Rise', hour, pairs)
    await upsertItemCatalog('Rise', 'Currency', [{ id: 'annul', name: 'Orb of Annulment' }])
  }

  it('returns named rows with supply and the main currencies', async () => {
    await store(72)
    const result = await handler({})
    expect(result).toMatchObject({ league: 'Rise', status: 'ok', latestHour: LAST_HOUR, coveredHours: 72, ranked: 1 })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]).toMatchObject({ id: 'annul', type: 'Currency', name: 'Orb of Annulment', stock: 40, drawdown: 0 })
    expect(result.rows[0]!.turnover).toBeCloseTo(1200)
    expect(result.references.map(entry => entry.id)).toEqual(['divine', 'exalted', 'chaos'])
    expect(await handler({})).toBe(result)
  })

  it('reports why there is no ranking', async () => {
    expect((await handler({})).status).toBe('empty')
    await store(10)
    expect(await handler({})).toMatchObject({ status: 'tooShort', coveredHours: 10, minHours: GGG_STABILITY_MIN_HOURS, rows: [] })
    expect((await readGggStability('Other')).status).toBe('notRecorded')
    runtime.gggExchange.enabled = false
    expect((await handler({})).status).toBe('disabled')
  })

  it('returns how far the items are below their high', async () => {
    await store(72, index => index < 60 ? 0.5 : 0.2)
    const result = await dropsHandler({})
    expect(result).toMatchObject({ league: 'Rise', status: 'ok', latestHour: LAST_HOUR })
    expect(Object.keys(result.drops).sort()).toEqual(['Currency:annul', 'Currency:chaos', 'Currency:divine', 'Currency:exalted'])
    expect(result.drops['Currency:annul']).toBeCloseTo(60)
    expect(result.drops['Currency:divine']).toBe(0)
    expect((await handler({})).rows[0]!.belowHigh).toBeCloseTo(60)
  })

  it('returns no drops without enough hours or recording', async () => {
    await store(10)
    expect(await dropsHandler({})).toMatchObject({ status: 'tooShort', drops: {} })
    query = { league: 'Other' }
    await expect(dropsHandler({})).rejects.toMatchObject({ statusCode: 400 })
    query = { league: 'Rise' }
    runtime.gggExchange.enabled = false
    expect(await dropsHandler({})).toMatchObject({ status: 'disabled', drops: {} })
  })

  it('rejects a missing league', async () => {
    query = {}
    await expect(dropsHandler({})).rejects.toMatchObject({ statusCode: 400 })
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
  })
})
