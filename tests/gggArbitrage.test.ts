import { beforeEach, describe, expect, it } from 'vitest'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

useTempDatabase('ggg-arbitrage')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 },
  public: { appVersion: '1.2.3' }
}
installNitroGlobals(runtime)

const { buildGggRefBook, gggArbitrageObservations, gggArbitrageStreak, readGggArbitrage, resetGggArbitrageCacheForTests } = await import('~~/server/utils/gggArbitrage')
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { resetGggItemLookupForTests } = await import('~~/server/utils/gggItemLookup')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')
const { useDb } = await import('~~/server/utils/db')
const { GGG_REFERENCE_ITEM_IDS } = await import('~~/shared/utils/gggItems')

const HOUR_MS = 3_600_000
const LAST_HOUR = Date.UTC(2026, 11, 20, 12)
const NOW = LAST_HOUR + HOUR_MS + 30 * 60_000
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'
const { divine: DIVINE, chaos: CHAOS, exalted: EXALTED } = GGG_REFERENCE_ITEM_IDS

function row(a: number, b: number, volA: number, volB: number, low = [1, 1], high = [1, 1]): number[] {
  return [a, b, volA, volB, low[0]!, low[1]!, high[0]!, high[1]!, 0, 0, 0, 0]
}

const REFS = { exalted: 1, divine: 2, chaos: 3 }

describe('arbitrage math', () => {
  it('compares the direct Exalted rate with the detours over Divine and Chaos', () => {
    const book = buildGggRefBook([[
      row(1, 2, 300, 1),
      row(3, 1, 30, 9),
      row(10, 1, 10, 80),
      row(10, 2, 10, 0.25, [40, 1], [20, 1]),
      row(10, 3, 10, 300)
    ]], new Set([1, 2, 3]))
    const observations = gggArbitrageObservations(book, REFS)
    expect(observations).toHaveLength(2)
    const viaDivine = observations.find(entry => entry.via === 'divine')!
    expect(viaDivine.direct).toBe(8)
    expect(viaDivine.indirect).toBeCloseTo(7.5)
    expect(viaDivine.deviation).toBeCloseTo(8 / 7.5 - 1)
    expect(viaDivine.volumeLegEx).toBeCloseTo(75)
    expect(viaDivine.spanLeg).toBeCloseTo(2)
    const viaChaos = observations.find(entry => entry.via === 'chaos')!
    expect(viaChaos.indirect).toBeCloseTo(9)
  })

  it('counts consecutive windows with a large deviation in the same direction', () => {
    expect(gggArbitrageStreak([-0.1, -0.2, -0.06, 0.2])).toBe(3)
    expect(gggArbitrageStreak([0.1, null, 0.1])).toBe(1)
    expect(gggArbitrageStreak([0.02, 0.1])).toBe(0)
    expect(gggArbitrageStreak([])).toBe(0)
  })
})

describe('readGggArbitrage', () => {
  beforeEach(async () => {
    resetGggArbitrageCacheForTests()
    resetGggItemLookupForTests()
    runtime.gggExchange.enabled = true
    const { db, tables } = await useDb()
    await db.delete(tables.gggExchangeHours)
    await db.delete(tables.gggExchangeItems)
    await db.delete(tables.itemCatalog)
  })

  it('evaluates the newest window with streak, reference triangle and item names', async () => {
    const index = await ensureGggItemIndexes([ANNUL, EXALTED, DIVINE, CHAOS])
    const annul = index.get(ANNUL)!
    const exalted = index.get(EXALTED)!
    const divine = index.get(DIVINE)!
    const chaos = index.get(CHAOS)!
    for (let hour = LAST_HOUR - 5 * HOUR_MS; hour <= LAST_HOUR; hour += HOUR_MS) {
      await storeGggExchangeHour('Rise', hour, [
        row(divine, exalted, 1, 300),
        row(chaos, exalted, 10, 3),
        row(divine, chaos, 1, 1000),
        row(annul, exalted, 1, 20),
        row(annul, divine, 100, 10),
        row(annul, chaos, 1, 50)
      ])
    }
    await upsertItemCatalog('Rise', 'Currency', [{ id: 'annul', name: 'Orb of Annulment' }])
    const result = await readGggArbitrage('Rise', 1, NOW)
    expect(result).toMatchObject({ status: 'ok', windowHours: 1, latestHour: LAST_HOUR, windowStart: LAST_HOUR, windows: 6 })
    expect(result.reference?.deviation).toBeCloseTo(0)
    const viaDivine = result.rows.find(entry => entry.via === 'divine')!
    expect(viaDivine).toMatchObject({ id: 'annul', type: 'Currency', name: 'Orb of Annulment', direct: 20, indirect: 30, streak: 6 })
    expect(viaDivine.deviation).toBeCloseTo(-100 / 3)
    expect(result.rows.find(entry => entry.via === 'chaos')!.indirect).toBeCloseTo(15)
    expect(result.summary).toMatchObject({ count: 2, negativeShare: 0.5 })
    expect((await readGggArbitrage('Other', 1, NOW)).status).toBe('notRecorded')
    runtime.gggExchange.enabled = false
    expect((await readGggArbitrage('Rise', 6, NOW)).status).toBe('disabled')
  })

  it('reports an empty league', async () => {
    expect((await readGggArbitrage('Rise', 6, NOW)).status).toBe('empty')
  })
})
