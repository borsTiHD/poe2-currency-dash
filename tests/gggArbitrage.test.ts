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

const { buildGggRefBook, gggArbitrageObservations, gggArbitrageReference } = await import('~~/shared/utils/gggArbitrage')
const { readGggArbitrage, resetGggArbitrageCacheForTests } = await import('~~/server/utils/gggArbitrage')
const { collectGggArbitrageLegs } = await import('~~/shared/utils/gggArbitrageLegs')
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
  it('compares the direct base rate with the detours over the other main currencies', () => {
    const book = buildGggRefBook([[
      row(1, 2, 300, 1),
      row(3, 1, 30, 9),
      row(10, 1, 10, 80),
      row(10, 2, 10, 0.25, [40, 1], [20, 1]),
      row(10, 3, 10, 300)
    ]], new Set([1, 2, 3]))
    const observations = gggArbitrageObservations(book, REFS, 'exalted')
    expect(observations).toHaveLength(2)
    const viaDivine = observations.find(entry => entry.via === 'divine')!
    expect(viaDivine.direct).toBe(8)
    expect(viaDivine.indirect).toBeCloseTo(7.5)
    expect(viaDivine.deviation).toBeCloseTo(8 / 7.5 - 1)
    expect(viaDivine.volumeLeg).toBeCloseTo(75)
    expect(viaDivine.spanLeg).toBeCloseTo(2)
    expect(observations.find(entry => entry.via === 'chaos')!.indirect).toBeCloseTo(9)
    const inDivine = gggArbitrageObservations(book, REFS, 'divine')
    expect(inDivine.map(entry => entry.via)).toEqual(['exalted'])
    expect(inDivine.find(entry => entry.via === 'exalted')!.indirect).toBeCloseTo(8 / 300)
    expect(gggArbitrageReference(book, REFS)).toEqual({ exaltedPerDivine: 300, chaosPerDivine: null, exaltedPerChaos: 0.3 })
  })
})

describe('collectGggArbitrageLegs', () => {
  it('sums the window, keeps the newest order book and compares the newest rate with the usual one', () => {
    const hours = Array.from({ length: 8 }, (_, hour) => ({
      hour,
      pairs: [[10, 1, 2, hour === 7 ? 40 : 20, 1, 1, 1, 1, hour, 100, hour + 5, 200]]
    }))
    const leg = collectGggArbitrageLegs(hours, new Set([1]), 5).get(10)!.get(1)!
    expect(leg).toEqual({ units: 6, hours: 8, itemStock: [7, 12], currencyStock: [100, 200], rateChange: 100 })
    const open = collectGggArbitrageLegs([{ hour: 0, pairs: [[1, 10, 0, 0, 1, 1, 1, 1, 30, 4, 60, 9]] }], new Set([1]), 0).get(10)!.get(1)!
    expect(open).toEqual({ units: 0, hours: 0, itemStock: [4, 9], currencyStock: [30, 60], rateChange: null })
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

  it('evaluates the newest window with history, main currency rates and item names', async () => {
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
    const result = await readGggArbitrage('Rise', 'exalted', 1, NOW)
    expect(result).toMatchObject({ status: 'ok', base: 'exalted', windowHours: 1, latestHour: LAST_HOUR, windowStart: LAST_HOUR, windows: 6 })
    expect(result.reference).toEqual({ exaltedPerDivine: 300, chaosPerDivine: 1000, exaltedPerChaos: 0.3 })
    const viaDivine = result.rows.find(entry => entry.via === 'divine')!
    expect(viaDivine).toMatchObject({ id: 'annul', type: 'Currency', name: 'Orb of Annulment', direct: 20, indirect: 30 })
    expect(viaDivine.history).toHaveLength(6)
    expect(viaDivine.history[5]).toBeCloseTo(-100 / 3)
    expect(viaDivine.deviation).toBeCloseTo(-100 / 3)
    expect(result.rows.find(entry => entry.via === 'chaos')!.indirect).toBeCloseTo(15)
    expect((await readGggArbitrage('Rise', 'divine', 1, NOW)).rows.map(entry => entry.via).sort()).toEqual(['chaos', 'exalted'])
    expect((await readGggArbitrage('Other', 'exalted', 1, NOW)).status).toBe('notRecorded')
    runtime.gggExchange.enabled = false
    expect((await readGggArbitrage('Rise', 'exalted', 6, NOW)).status).toBe('disabled')
  })

  it('adds the rates of the newest hour next to the window averages', async () => {
    const index = await ensureGggItemIndexes([ANNUL, EXALTED, DIVINE, CHAOS])
    const annul = index.get(ANNUL)!
    const exalted = index.get(EXALTED)!
    const divine = index.get(DIVINE)!
    const chaos = index.get(CHAOS)!
    await storeGggExchangeHour('Rise', LAST_HOUR - HOUR_MS, [
      row(divine, exalted, 1, 300),
      row(chaos, exalted, 10, 3),
      row(annul, exalted, 1, 20),
      row(annul, divine, 100, 10),
      row(annul, chaos, 1, 50)
    ])
    await storeGggExchangeHour('Rise', LAST_HOUR, [
      row(divine, exalted, 1, 400),
      row(annul, exalted, 1, 30),
      row(annul, divine, 100, 10)
    ])
    const result = await readGggArbitrage('Rise', 'exalted', 3, NOW)
    expect(result.reference).toMatchObject({ exaltedPerDivine: 350, exaltedPerChaos: 0.3 })
    expect(result.latestReference).toEqual({ exaltedPerDivine: 400, chaosPerDivine: null, exaltedPerChaos: null })
    const viaDivine = result.rows.find(entry => entry.via === 'divine')!
    expect(viaDivine).toMatchObject({ direct: 25, indirect: 35, latest: { direct: 30, indirect: 40 } })
    expect(result.rows.find(entry => entry.via === 'chaos')!.latest).toBeNull()
    expect(result.statsHours).toBe(2)
    expect(viaDivine.legs.direct).toEqual({ units: 2, hours: 2, itemStock: [0, 0], currencyStock: [0, 0], rateChange: null })
    expect(result.mainLegs.divine).toMatchObject({ units: 2, hours: 2 })
    expect(result.mainLegs.exalted).toBeUndefined()
  })

  it('reports an empty league', async () => {
    expect((await readGggArbitrage('Rise', 'exalted', 6, NOW)).status).toBe('empty')
  })
})
