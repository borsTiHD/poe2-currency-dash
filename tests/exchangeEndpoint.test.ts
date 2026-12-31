import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExchangeApiResponse, ExchangeOverviewResponse } from '~~/shared/types/poe'
import { createTestError, installNitroGlobals, testStorage } from './helpers/nitro'

const fetchExchange = vi.fn<(league: string, type: string) => Promise<ExchangeOverviewResponse>>()
const assertKnownLeague = vi.fn<(league: string) => Promise<void>>()
const recordSnapshotFromOverview = vi.fn<(...args: unknown[]) => Promise<void>>()
const buildTrackedItemsOverview = vi.fn<(league: string) => Promise<ExchangeOverviewResponse>>()

vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: 'poe.ninja', fetchExchange })
}))
vi.mock('~~/server/utils/leagues', () => ({
  assertKnownLeague: (league: string) => assertKnownLeague(league)
}))
vi.mock('~~/server/utils/snapshotStore', () => ({
  recordSnapshotFromOverview: (...args: unknown[]) => recordSnapshotFromOverview(...args)
}))
const isRecordedPair = vi.fn<(league: string, type: string) => Promise<boolean>>()
vi.mock('~~/server/utils/recording', () => ({
  isRecordedPair: (league: string, type: string) => isRecordedPair(league, type)
}))
const loadGggOverview = vi.fn<(league: string, type: string) => Promise<unknown>>()
vi.mock('~~/server/utils/gggOverview', () => ({
  loadGggOverview: (league: string, type: string) => loadGggOverview(league, type)
}))
vi.mock('~~/server/utils/tradeItemsOverview', () => ({
  buildTrackedItemsOverview: (league: string) => buildTrackedItemsOverview(league)
}))

let query: Record<string, unknown> = {}
const runtime = { trade: { enabled: true } }
installNitroGlobals(runtime, () => query)

const handler = (await import('~~/server/api/exchange.get')).default as unknown as (event: unknown) => Promise<ExchangeApiResponse>

const { EXCHANGE_MAX_STALE_MS, resetExchangeRefreshState } = await import('~~/server/utils/exchangeCache')

const OVERVIEW: ExchangeOverviewResponse = {
  core: { items: [], rates: { exalted: 400 }, primary: 'divine' },
  lines: [{ id: 'exalted', primaryValue: 0.0025 }],
  items: [{ id: 'exalted', name: 'Exalted Orb' }],
  sparklineWindowHours: 168
}

beforeEach(() => {
  query = {}
  testStorage.items.clear()
  resetExchangeRefreshState()
  runtime.trade.enabled = true
  fetchExchange.mockReset().mockResolvedValue(OVERVIEW)
  assertKnownLeague.mockReset().mockResolvedValue(undefined)
  recordSnapshotFromOverview.mockReset().mockResolvedValue(undefined)
  isRecordedPair.mockReset().mockResolvedValue(true)
  buildTrackedItemsOverview.mockReset()
  loadGggOverview.mockReset().mockResolvedValue(null)
})

describe('GET /api/exchange', () => {
  it('validates league and type before any upstream call', async () => {
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
    query = { league: 'L', type: 'Nope' }
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
    expect(assertKnownLeague).not.toHaveBeenCalled()

    query = { league: 'random-league', type: 'Currency' }
    assertKnownLeague.mockRejectedValueOnce(createTestError({ statusCode: 400, statusMessage: 'Unknown league' }))
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
    expect(fetchExchange).not.toHaveBeenCalled()
  })

  it('fetches upstream, records a snapshot and returns a live response', async () => {
    query = { league: 'Rise', type: 'Currency' }
    const response = await handler({})
    expect(assertKnownLeague).toHaveBeenCalledWith('Rise')
    expect(fetchExchange).toHaveBeenCalledWith('Rise', 'Currency')
    expect(recordSnapshotFromOverview).toHaveBeenCalledWith('Rise', 'Currency', OVERVIEW.lines, 'divine', { exalted: 400 }, OVERVIEW.items)
    expect(response).toMatchObject({
      league: 'Rise',
      type: 'Currency',
      source: 'live',
      provider: 'poe.ninja',
      sparklineWindowHours: 168,
      lines: OVERVIEW.lines
    })
  })

  it('answers from the GGG exchange hours without a provider request and falls back when they fail', async () => {
    query = { league: 'Rise', type: 'Currency' }
    loadGggOverview.mockResolvedValueOnce({ ...OVERVIEW, pricesUntil: 1_000 })
    expect(await handler({})).toMatchObject({ provider: 'poe.ninja', priceSource: 'ggg', pricesUntil: 1_000, lines: OVERVIEW.lines })
    expect(fetchExchange).not.toHaveBeenCalled()
    expect(recordSnapshotFromOverview).not.toHaveBeenCalled()

    loadGggOverview.mockRejectedValueOnce(new Error('database is locked'))
    const fallback = await handler({})
    expect(fallback.priceSource).toBeUndefined()
    expect(fetchExchange).toHaveBeenCalledOnce()
  })

  it('serves pairs that are not recorded live without storing a snapshot', async () => {
    query = { league: 'Hardcore Rise', type: 'UniqueArmours' }
    isRecordedPair.mockResolvedValueOnce(false)
    await expect(handler({})).resolves.toMatchObject({ source: 'live', league: 'Hardcore Rise' })
    expect(isRecordedPair).toHaveBeenCalledWith('Hardcore Rise', 'UniqueArmours')
    expect(fetchExchange).toHaveBeenCalledOnce()
    expect(recordSnapshotFromOverview).not.toHaveBeenCalled()
  })

  it('defaults the type to Currency and survives snapshot write failures', async () => {
    query = { league: 'Rise' }
    recordSnapshotFromOverview.mockRejectedValueOnce(new Error('disk full'))
    await expect(handler({})).resolves.toMatchObject({ type: 'Currency', source: 'live' })
  })

  it('serves tracked items locally without calling the provider', async () => {
    query = { league: 'Rise', type: 'TrackedItems' }
    buildTrackedItemsOverview.mockResolvedValueOnce({ ...OVERVIEW, lines: [{ id: 'belt', primaryValue: 0.1 }] })
    const response = await handler({})
    expect(fetchExchange).not.toHaveBeenCalled()
    expect(recordSnapshotFromOverview).not.toHaveBeenCalled()
    expect(response).toMatchObject({ source: 'cache', lines: [{ id: 'belt', primaryValue: 0.1 }] })

    runtime.trade.enabled = false
    await expect(handler({})).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe('outdated cached responses', () => {
  const KEY = '/cache:nitro/handlers:poe2-exchange:exchangepoeninjaRiseUniqueArmours.json'
  const OLD = { league: 'Rise', type: 'UniqueArmours', lines: [{ id: 'old', primaryValue: 1 }] }

  function store(ageMs: number) {
    const entry = { mtime: Date.now() - ageMs, value: { code: 200, headers: {}, body: OLD } }
    testStorage.items.set(KEY, entry)
    return entry
  }

  beforeEach(() => {
    query = { league: 'Rise', type: 'UniqueArmours' }
  })

  it('leaves entries below the maximum age to the cache', async () => {
    const entry = store(EXCHANGE_MAX_STALE_MS - 60_000)
    await handler({})
    expect(testStorage.items.get(KEY)).toBe(entry)
  })

  it('drops older entries before answering, so the visitor waits for the new prices', async () => {
    store(EXCHANGE_MAX_STALE_MS + 60_000)
    fetchExchange.mockImplementationOnce(async () => {
      expect(testStorage.items.has(KEY)).toBe(false)
      return OVERVIEW
    })
    expect(await handler({})).toMatchObject({ source: 'live', lines: OVERVIEW.lines })
  })

  it('answers everyone with the old prices when the provider fails and keeps them in the cache', async () => {
    const entry = store(EXCHANGE_MAX_STALE_MS * 48)
    fetchExchange.mockRejectedValue(createTestError({ statusCode: 503, statusMessage: 'busy' }))
    const first = handler({})
    await Promise.resolve()
    expect(await Promise.all([first, handler({})])).toEqual([OLD, OLD])
    expect(testStorage.items.get(KEY)).toBe(entry)
  })

  it('does not make the next visitors wait again right after a failure', async () => {
    const entry = store(EXCHANGE_MAX_STALE_MS * 2)
    fetchExchange.mockRejectedValueOnce(new Error('timeout'))
    await handler({})
    fetchExchange.mockImplementationOnce(async () => {
      expect(testStorage.items.get(KEY)).toBe(entry)
      return OVERVIEW
    })
    await handler({})
    expect(fetchExchange).toHaveBeenCalledTimes(2)
  })

  it('still rejects invalid requests', async () => {
    store(EXCHANGE_MAX_STALE_MS * 2)
    assertKnownLeague.mockRejectedValueOnce(createTestError({ statusCode: 400, statusMessage: 'Unknown league' }))
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
  })
})
