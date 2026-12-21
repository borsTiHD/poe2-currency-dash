import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const fetchUpstreamJson = vi.fn<(url: string, opts?: Record<string, unknown>) => Promise<unknown>>()

vi.mock('~~/server/utils/upstreamFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~~/server/utils/upstreamFetch')>()
  return { ...actual, fetchUpstreamJson: (url: string, opts?: Record<string, unknown>) => fetchUpstreamJson(url, opts) }
})

const db = useTempDatabase('ggg-exchange')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 },
  public: { appVersion: '1.2.3' }
}
installNitroGlobals(runtime)

const {
  extractGggLeaguePairs,
  findGggLeagueStartHour,
  lastCompletedGggHour,
  GGG_EXCHANGE_BASE_URL,
  GGG_EXCHANGE_TASK
} = await import('~~/server/utils/gggExchange')
const { runGggExchangeTask, nextGggExchangeRunAt, gggExchangeDelayAfter, readGggRunProgress, onGggHoursStored } = await import('~~/server/utils/gggExchangeTask')
const { readGggLeagueSummaries, countGggItems, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { readGggExchangeStatus } = await import('~~/server/utils/gggExchangeStatus')
const { useDb } = await import('~~/server/utils/db')
const { GGG_REFERENCE_ITEM_IDS } = await import('~~/shared/utils/gggItems')

const HOUR = 3600
const DIVINE = GGG_REFERENCE_ITEM_IDS.divine
const CHAOS = GGG_REFERENCE_ITEM_IDS.chaos
const REGAL = 'Metadata/Items/Currency/CurrencyUpgradeMagicToRare'
const ALCH = 'Metadata/Items/Currency/CurrencyUpgradeToRare'
const NOW = Date.UTC(2026, 11, 20, 14, 37, 0)
const LATEST = Date.UTC(2026, 11, 20, 13) / 1000
const LEAGUE_START = LATEST - 5 * HOUR

function market(league: string, a: string, b: string, volA: number, volB: number) {
  return {
    league,
    market_id: `${a}|${b}`,
    market_pair: [a, b],
    volume_traded: { [a]: volA, [b]: volB },
    lowest_ratio: { [a]: volA ? 1 : 0, [b]: volA ? 20 : 0 },
    highest_ratio: { [a]: volA ? 1 : 0, [b]: volA ? 25 : 0 },
    lowest_stock: { [a]: 10, [b]: 200 },
    highest_stock: { [a]: 15, [b]: 300 }
  }
}

function marketsFor(hour: number) {
  const markets = [market('Standard', DIVINE, CHAOS, 1, 20)]
  if (hour >= LEAGUE_START) {
    markets.push(
      market('Rise', DIVINE, CHAOS, 100, 2200),
      market('Rise', REGAL, ALCH, 5, 7),
      market('Rise', REGAL, CHAOS, 0, 0)
    )
  }
  return markets
}

const requested: number[] = []

function installExchange(options: { failAt?: number, latest?: number } = {}) {
  fetchUpstreamJson.mockImplementation(async (url: string) => {
    const hour = Number(url.slice(GGG_EXCHANGE_BASE_URL.length + 1))
    requested.push(hour)
    if (hour === options.failAt) throw new Error('Upstream request to web.poecdn.com failed (500)')
    if (hour > (options.latest ?? LATEST)) throw new Error('Upstream request to web.poecdn.com failed (404)')
    return { next_change_id: hour + HOUR, markets: marketsFor(hour) }
  })
}

async function clearTables() {
  const { db: database, tables } = await useDb()
  await database.delete(tables.gggExchangeHours)
  await database.delete(tables.gggExchangeItems)
  await database.delete(tables.schedulerDiagnostics)
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  fetchUpstreamJson.mockReset()
  requested.length = 0
  runtime.snapshot.leagues = 'Rise'
  runtime.gggExchange = { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 }
  await clearTables()
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(() => db.cleanup())

describe('GGG exchange parsing', () => {
  const markets = [
    market('Rise', DIVINE, CHAOS, 100, 2200),
    market('Rise', REGAL, ALCH, 5, 7),
    market('Rise', REGAL, CHAOS, 0, 0),
    market('Other', DIVINE, CHAOS, 1, 20),
    { league: 'Rise', market_pair: ['only-one'] },
    null
  ]

  it('filters pairs by mode and league', () => {
    const pairs = (mode: 'reference' | 'traded' | 'all') => (extractGggLeaguePairs(markets, ['Rise'], mode).get('Rise') ?? []).map(row => `${row.a}|${row.b}`)
    expect(pairs('reference')).toEqual([`${DIVINE}|${CHAOS}`])
    expect(pairs('traded')).toEqual([`${DIVINE}|${CHAOS}`, `${REGAL}|${ALCH}`])
    expect(pairs('all')).toEqual([`${DIVINE}|${CHAOS}`, `${REGAL}|${ALCH}`, `${REGAL}|${CHAOS}`])
    expect(extractGggLeaguePairs(markets, ['Rise'], 'all').has('Other')).toBe(false)
  })

  it('keeps the value order volume, ratios and stock for both sides', () => {
    const [row] = extractGggLeaguePairs(markets, ['Rise'], 'reference').get('Rise') ?? []
    expect(row?.values).toEqual([100, 2200, 1, 20, 1, 25, 10, 200, 15, 300])
  })

  it('never returns the running hour', () => {
    expect(lastCompletedGggHour(NOW, 5 * 60_000)).toBe(LATEST)
    expect(lastCompletedGggHour(Date.UTC(2026, 11, 20, 14, 3), 5 * 60_000)).toBe(LATEST - HOUR)
  })

  it('finds the league start hour by binary search', async () => {
    const has = async (hour: number) => hour >= LEAGUE_START
    expect(await findGggLeagueStartHour('Rise', LATEST - 100 * HOUR, LATEST, has)).toBe(LEAGUE_START)
    expect(await findGggLeagueStartHour('Rise', LEAGUE_START + HOUR, LATEST, has)).toBe(LEAGUE_START + HOUR)
    expect(await findGggLeagueStartHour('Rise', LATEST - 10 * HOUR, LATEST, async () => false)).toBeNull()
  })

  it('schedules the next run after the full hour plus the publication delay', () => {
    const delay = 5 * 60_000
    expect(nextGggExchangeRunAt(NOW, delay)).toBe(Date.UTC(2026, 11, 20, 15, 5))
    expect(nextGggExchangeRunAt(Date.UTC(2026, 11, 20, 14, 2), delay)).toBe(Date.UTC(2026, 11, 20, 14, 5))
    expect(gggExchangeDelayAfter({ status: 'ok', behind: true, fetchedHours: 24 }, NOW, delay)).toBe(10_000)
    expect(gggExchangeDelayAfter({ status: 'error', behind: true, fetchedHours: 0 }, NOW, delay)).toBe(5 * 60_000)
    expect(gggExchangeDelayAfter({ status: 'ok', behind: false, fetchedHours: 1 }, NOW, delay)).toBe(Date.UTC(2026, 11, 20, 15, 5) - NOW)
  })
})

describe('snapshot:ggg-exchange task', () => {
  it('reports loading progress and the remaining time while hours are missing', async () => {
    installExchange()
    runtime.gggExchange.maxHoursPerRun = 2
    await runGggExchangeTask(NOW)
    const status = await readGggExchangeStatus(NOW)
    expect(status.leagues[0]).toMatchObject({ state: 'loading', hours: 2, expectedHours: 6, behindHours: 4 })
    expect(status.leagues[0]?.estimatedRemainingMs).toBeGreaterThan(0)
    expect(status.running).toBeNull()
  })

  it('shows the run progress while a run is going on', async () => {
    let seen: ReturnType<typeof readGggRunProgress> = null
    fetchUpstreamJson.mockImplementation(async (url: string) => {
      const hour = Number(url.slice(GGG_EXCHANGE_BASE_URL.length + 1))
      seen ??= readGggRunProgress()
      return { next_change_id: hour + HOUR, markets: marketsFor(hour) }
    })
    runtime.gggExchange.backfill = false
    await runGggExchangeTask(NOW)
    expect(seen).toMatchObject({ phase: 'loading', currentHour: LATEST * 1000, fetchedHours: 0, plannedHours: 1 })
    expect(readGggRunProgress()).toBeNull()
  })

  it('backfills from the league start, then continues hour by hour', async () => {
    installExchange()
    const first = await runGggExchangeTask(NOW)
    expect(first).toMatchObject({ status: 'ok', behind: false, fetchedHours: 6 })
    expect(fetchUpstreamJson.mock.calls.every(([, opts]) => opts?.priority === 'scheduler' && String(opts?.userAgent).startsWith('poe2-currency-dash/1.2.3'))).toBe(true)
    expect(requested.every(hour => hour <= LATEST)).toBe(true)

    const [summary] = await readGggLeagueSummaries()
    expect(summary).toMatchObject({ league: 'Rise', hours: 6, firstHour: LEAGUE_START * 1000, lastHour: LATEST * 1000 })
    expect(summary?.bytes).toBeGreaterThan(0)
    expect(await countGggItems()).toBe(2)

    requested.length = 0
    installExchange({ latest: LATEST + HOUR })
    vi.setSystemTime(NOW + 3_600_000)
    const next = await runGggExchangeTask(NOW + 3_600_000)
    expect(next).toMatchObject({ status: 'ok', behind: false, fetchedHours: 1 })
    expect(requested).toEqual([LATEST + HOUR])
  })

  it('spreads a long backfill over several runs and notifies listeners once caught up', async () => {
    installExchange()
    const events: unknown[] = []
    const unsubscribe = onGggHoursStored((event) => {
      events.push(event)
    })
    runtime.gggExchange.maxHoursPerRun = 4
    expect(await runGggExchangeTask(NOW)).toMatchObject({ status: 'ok', behind: true, fetchedHours: 4 })
    expect(events).toEqual([])
    expect(await runGggExchangeTask(NOW)).toMatchObject({ status: 'ok', behind: false, fetchedHours: 2 })
    expect(events).toEqual([{ league: 'Rise', latestHour: LATEST * 1000 }])
    expect(await runGggExchangeTask(NOW)).toMatchObject({ fetchedHours: 0 })
    expect(events).toHaveLength(1)
    unsubscribe()
    expect((await readGggLeagueSummaries())[0]?.hours).toBe(6)
  })

  it('records only from now on without backfill', async () => {
    installExchange()
    runtime.gggExchange.backfill = false
    expect(await runGggExchangeTask(NOW)).toMatchObject({ fetchedHours: 1 })
    expect(requested).toEqual([LATEST])
  })

  it('stores all traded pairs when configured', async () => {
    installExchange()
    runtime.gggExchange.pairs = 'traded'
    runtime.gggExchange.backfill = false
    await runGggExchangeTask(NOW)
    const { db: database, tables } = await useDb()
    const [row] = await database.select().from(tables.gggExchangeHours)
    expect(row?.pairCount).toBe(2)
    expect(row?.pairs).toHaveLength(2)
    expect(row?.pairs[0]).toHaveLength(12)
  })

  it('stops at a failing hour and resumes there in the next run', async () => {
    installExchange()
    runtime.gggExchange.maxHoursPerRun = 2
    expect(await runGggExchangeTask(NOW)).toMatchObject({ status: 'ok', behind: true, fetchedHours: 2 })

    installExchange({ failAt: LEAGUE_START + 3 * HOUR })
    runtime.gggExchange.maxHoursPerRun = 24
    const failed = await runGggExchangeTask(NOW)
    expect(failed).toMatchObject({ status: 'error', behind: true, fetchedHours: 1 })
    expect(failed.error).toContain('500')

    installExchange()
    requested.length = 0
    expect(await runGggExchangeTask(NOW)).toMatchObject({ status: 'ok', behind: false, fetchedHours: 3 })
    expect(requested[0]).toBe(LEAGUE_START + 3 * HOUR)
    expect((await readGggLeagueSummaries())[0]?.hours).toBe(6)
  })

  it('does nothing when disabled', async () => {
    installExchange()
    runtime.gggExchange.enabled = false
    expect(await runGggExchangeTask(NOW)).toEqual({ status: 'disabled', behind: false, fetchedHours: 0 })
    expect(requested).toEqual([])
  })

  it('drops hours beyond the retention and unrecorded leagues after the grace period', async () => {
    installExchange()
    runtime.gggExchange.backfill = false
    await storeGggExchangeHour('Rise', NOW - 200 * 24 * 3_600_000, [])
    await storeGggExchangeHour('Gone', NOW - 30 * 24 * 3_600_000, [])
    await storeGggExchangeHour('Recent', NOW - 24 * 3_600_000, [])
    await runGggExchangeTask(NOW)
    const leagues = (await readGggLeagueSummaries()).map(summary => summary.league)
    expect(leagues).toEqual(expect.arrayContaining(['Rise', 'Recent']))
    expect(leagues).not.toContain('Gone')
    expect((await readGggLeagueSummaries()).find(summary => summary.league === 'Rise')?.hours).toBe(1)
  })

  it('reports the status for the server info page', async () => {
    installExchange()
    runtime.gggExchange.backfill = false
    await runGggExchangeTask(NOW)
    const status = await readGggExchangeStatus(NOW)
    expect(status).toMatchObject({
      enabled: true,
      running: null,
      pairsMode: 'reference',
      backfill: false,
      retentionDays: 125,
      latestPublishedHour: LATEST * 1000,
      items: 2,
      leagues: [{ league: 'Rise', state: 'complete', hours: 1, expectedHours: 1, lastPairCount: 1, behindHours: 0, estimatedRemainingMs: null }]
    })
    const [league] = status.leagues
    expect(league?.bytes).toBeGreaterThan(0)
    expect(status.totalBytes).toBe(league?.bytes)
    expect(league?.projectedBytes).toBe((league?.bytes ?? 0) * 125 * 24)
    expect(status.lastRun?.task).toBe(GGG_EXCHANGE_TASK)
    expect(status.lastRun?.results).toEqual([{ league: 'Rise', ok: true, points: 1 }])
  })
})
