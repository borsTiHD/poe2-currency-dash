import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MoversApiResponse } from '~~/shared/types/poe'
import { appendSnapshot } from '~~/server/utils/snapshotStore'
import { useDb } from '~~/server/utils/db'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const HOUR_MS = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0)
const LEAGUE = 'Movers-League'
const db = useTempDatabase('movers-endpoint')
let query: Record<string, string> = {}
installNitroGlobals({ snapshot: { intervalMinutes: 60, retentionDays: 125 } }, () => query)

const handler = (await import('~~/server/api/movers.get')).default as unknown as (event: unknown) => Promise<MoversApiResponse>

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  await appendSnapshot({ t: NOW - 48 * HOUR_MS, league: LEAGUE, type: 'Currency', rates: { divine: 1, exalted: 0.003 } })
  await appendSnapshot({ t: NOW - 20 * HOUR_MS, league: LEAGUE, type: 'Currency', rates: { divine: 1, exalted: 0.004 } })
  await appendSnapshot({ t: NOW - HOUR_MS, league: LEAGUE, type: 'Currency', rates: { divine: 1, exalted: 0.0045 } })
  await appendSnapshot({ t: NOW, league: LEAGUE, type: 'Currency', rates: { divine: 1, exalted: 0.005 } })
  await appendSnapshot({ t: NOW, league: LEAGUE, type: 'Runes', rates: { divine: 1, rune: 0.1 } })
})

beforeEach(() => {
  historyRateLimiter.reset()
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('GET /api/movers with calculated snapshots', () => {
  it('starts at the first snapshot that prices most of the latest items', async () => {
    const league = 'Fresh-League'
    const { db: database, tables } = await useDb()
    const items = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, index) => [`item${index}`, 1]))
    await database.insert(tables.snapshots).values([
      { league, type: 'Runes', t: NOW - 30 * HOUR_MS, rates: items(2), source: 'ggg' },
      { league, type: 'Runes', t: NOW - 20 * HOUR_MS, rates: items(9), source: 'ggg' }
    ])
    await appendSnapshot({ t: NOW, league, type: 'Runes', rates: items(10) })
    query = { league, type: 'Runes', range: 'all' }
    expect((await handler({})).start?.t).toBe(NOW - 20 * HOUR_MS)
  })
})

describe('GET /api/movers outliers', () => {
  const rates: Record<number, Record<string, number>> = {
    30: { brief: 0.1, held: 0.1, start: 50, fresh: 1 },
    29: { brief: 0.1, held: 0.1, start: 0.1 },
    28: { brief: 0.1, held: 0.1, start: 0.1 },
    27: { brief: 0.1, held: 0.1, start: 0.1 },
    3: { brief: 0.1, held: 5, start: 0.1 },
    2: { brief: 0.1, held: 5, start: 0.1 },
    1: { brief: 30, held: 5, start: 0.1 },
    0: { brief: 31, held: 5, start: 0.1, fresh: 40 }
  }

  async function store(league: string) {
    for (const [hours, values] of Object.entries(rates).reverse()) {
      await appendSnapshot({ t: NOW - Number(hours) * HOUR_MS, league, type: 'Runes', rates: { divine: 1, ...values } })
    }
    query = { league, type: 'Runes', range: 'all' }
  }

  it('names prices that the snapshots around do not back', async () => {
    await store('Outlier-League')
    const response = await handler({})
    expect(response.start?.t).toBe(NOW - 30 * HOUR_MS)
    expect(response.unsettled).toEqual({ start: ['start'], end: ['brief'] })
  })

  it('counts a price again once enough later snapshots back it', async () => {
    await store('Settled-League')
    for (const hours of [1, 2]) {
      await appendSnapshot({ t: NOW + hours * HOUR_MS, league: 'Settled-League', type: 'Runes', rates: { divine: 1, brief: 30, held: 5, start: 0.1 } })
    }
    expect((await handler({})).unsettled.end).toEqual([])
  })
})

describe('GET /api/movers', () => {
  it('returns the first snapshot inside the range and the latest snapshot', async () => {
    query = { league: LEAGUE, type: 'Currency', range: '24h' }
    const response = await handler({})
    expect(response).toMatchObject({ league: LEAGUE, type: 'Currency', range: '24h' })
    expect(response.start).toEqual({ t: NOW - 20 * HOUR_MS, rates: { divine: 1, exalted: 0.004 } })
    expect(response.end).toEqual({ t: NOW, rates: { divine: 1, exalted: 0.005 } })
  })

  it('uses the oldest snapshot for the all range', async () => {
    query = { league: LEAGUE, type: 'Currency', range: 'all' }
    const response = await handler({})
    expect(response.start?.t).toBe(NOW - 48 * HOUR_MS)
  })

  it('falls back to the previous snapshot for short ranges with only the latest one inside', async () => {
    vi.setSystemTime(NOW + 30 * 60 * 1000)
    try {
      query = { league: LEAGUE, type: 'Currency', range: '1h' }
      const response = await handler({})
      expect(response.range).toBe('1h')
      expect(response.start).toEqual({ t: NOW - HOUR_MS, rates: { divine: 1, exalted: 0.0045 } })
      expect(response.end?.t).toBe(NOW)
      query = { league: LEAGUE, type: 'Currency', range: '6h' }
      expect((await handler({})).start?.t).toBe(NOW - HOUR_MS)
    } finally {
      vi.setSystemTime(NOW)
    }
  })

  it('does not fall back further than one snapshot interval before the range start', async () => {
    vi.setSystemTime(NOW + 150 * 60 * 1000)
    try {
      query = { league: LEAGUE, type: 'Currency', range: '1h' }
      expect(await handler({})).toMatchObject({ start: null, end: null })
    } finally {
      vi.setSystemTime(NOW)
    }
  })

  it('returns no window when fewer than two snapshots exist in the range', async () => {
    query = { league: LEAGUE, type: 'Runes', range: '30d' }
    expect(await handler({})).toMatchObject({ start: null, end: null })
    query = { league: 'Unknown-League', type: 'Currency', range: '24h' }
    expect(await handler({})).toMatchObject({ start: null, end: null })
  })

  it('validates league, type and range', async () => {
    query = { type: 'Currency', range: '24h' }
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
    query = { league: LEAGUE, type: 'Bogus', range: '24h' }
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
    query = { league: LEAGUE, type: 'Currency', range: '1y' }
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
  })
})
