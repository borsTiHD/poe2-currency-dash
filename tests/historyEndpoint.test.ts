import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ExchangeType, HistoryApiResponse } from '~~/shared/types/poe'
import { snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'
import { appendSnapshot } from '~~/server/utils/snapshotStore'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { LIMIT_DEFAULTS } from '~~/server/utils/limits'
import { installRequestGlobals } from './helpers/nitro'

const tempDir = mkdtempSync(join(tmpdir(), 'poe2-history-endpoint-'))
const originalDbPath = process.env.NUXT_DATABASE_PATH
const HOUR_MS = 60 * 60 * 1000
const TRACKED_TYPE: ExchangeType = 'TrackedItems'
const TRACKED_ID = 'heavy-belt-normal-ilvl82'
const LEAGUE = 'Test-Tracked-History'

let currentQuery: Record<string, string> = {}
let historyHandler: ((event: unknown) => Promise<HistoryApiResponse>) | null = null

beforeAll(async () => {
  process.env.NUXT_DATABASE_PATH = join(tempDir, 'snapshots.sqlite')
  const runtime = {
    exchangeProvider: 'poe.ninja',
    demo: { enabled: false },
    snapshot: { intervalMinutes: 60, retentionDays: 125 },
    trade: {
      enabled: true,
      searchEnabled: true,
      itemIntervalMinutes: 120,
      itemsConfig: ''
    }
  }
  const globals = globalThis as unknown as Record<string, unknown>
  globals.useRuntimeConfig = () => runtime
  globals.defineEventHandler = (handler: unknown) => handler
  globals.getQuery = () => currentQuery
  globals.createError = (input: Record<string, unknown>) => Object.assign(new Error(String(input.statusMessage ?? 'error')), input)
  installRequestGlobals()

  const nowBucket = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  await appendSnapshot({
    t: nowBucket - 2 * HOUR_MS,
    league: LEAGUE,
    type: TRACKED_TYPE,
    rates: { divine: 1, [TRACKED_ID]: 0.03707 }
  })
  await appendSnapshot({
    t: nowBucket - HOUR_MS,
    league: LEAGUE,
    type: TRACKED_TYPE,
    rates: { divine: 1, [TRACKED_ID]: 0.03707 }
  })
  await appendSnapshot({
    t: nowBucket,
    league: LEAGUE,
    type: TRACKED_TYPE,
    rates: { divine: 1, [TRACKED_ID]: 0.07835 }
  })

  const module = await import('~~/server/api/history.get')
  historyHandler = module.default as unknown as (event: unknown) => Promise<HistoryApiResponse>
})

afterAll(() => {
  if (originalDbPath === undefined) Reflect.deleteProperty(process.env, 'NUXT_DATABASE_PATH')
  else process.env.NUXT_DATABASE_PATH = originalDbPath
  rmSync(tempDir, { recursive: true, force: true })
})

describe('GET /api/history', () => {
  it('reports the snapshot storage interval for tracked items and returns all hourly points', async () => {
    currentQuery = {
      league: LEAGUE,
      type: TRACKED_TYPE,
      target: 'divine',
      ids: TRACKED_ID,
      resolution: 'auto'
    }
    const response = await historyHandler!({})
    expect(response.snapshotCount).toBe(3)
    expect(response.snapshotIntervalMinutes).toBe(60)
    expect(response.resolutionMinutes).toBeNull()

    const points = response.points[TRACKED_ID] ?? []
    expect(points).toHaveLength(3)

    const step = snapshotBucketMs(response.snapshotIntervalMinutes)
    const end = snapshotBucket(Date.now(), step)
    const start = snapshotBucket(end - 24 * HOUR_MS, step)
    for (const point of points) {
      expect(point.t).toBeGreaterThanOrEqual(start)
      expect(point.t).toBeLessThanOrEqual(end)
      expect((point.t - start) % step).toBe(0)
    }
  })

  it('only returns the requested ids and rejects too many ids', async () => {
    currentQuery = {
      league: LEAGUE,
      type: TRACKED_TYPE,
      target: 'divine',
      ids: TRACKED_ID
    }
    const response = await historyHandler!({})
    expect(Object.keys(response.points)).toEqual([TRACKED_ID])
    expect(response.points[TRACKED_ID]?.map(p => p.v)).toEqual([0.03707, 0.03707, 0.07835])

    currentQuery = {
      league: LEAGUE,
      type: TRACKED_TYPE,
      target: 'divine',
      ids: Array.from({ length: 101 }, (_, i) => `id-${i}`).join(',')
    }
    await expect(historyHandler!({})).rejects.toThrow(/Too many ids/)

    currentQuery = { league: LEAGUE, type: TRACKED_TYPE, target: 'divine' }
    await expect(historyHandler!({})).rejects.toThrow(/Missing ids/)
    currentQuery = { league: LEAGUE, type: TRACKED_TYPE, target: 'divine', metaOnly: '1' }
    const meta = await historyHandler!({})
    expect(meta.snapshotCount).toBe(3)
    expect(meta.points).toEqual({})
  })

  it('rejects invalid resolution values', async () => {
    currentQuery = {
      league: LEAGUE,
      type: TRACKED_TYPE,
      target: 'divine',
      resolution: 'nope'
    }
    await expect(historyHandler!({})).rejects.toThrow(/Invalid resolution/)
  })

  it('rejects oversized league, target and id values', async () => {
    const long = 'x'.repeat(201)
    currentQuery = { league: long, type: TRACKED_TYPE, target: 'divine', metaOnly: '1' }
    await expect(historyHandler!({})).rejects.toMatchObject({ statusCode: 400 })
    currentQuery = { league: LEAGUE, type: TRACKED_TYPE, target: long, metaOnly: '1' }
    await expect(historyHandler!({})).rejects.toMatchObject({ statusCode: 400 })
    currentQuery = { league: LEAGUE, type: TRACKED_TYPE, target: 'divine', ids: long }
    await expect(historyHandler!({})).rejects.toMatchObject({ statusCode: 400, statusMessage: 'Invalid id' })
  })

  it('limits history requests per client', async () => {
    historyRateLimiter.reset()
    currentQuery = { league: LEAGUE, type: TRACKED_TYPE, target: 'divine', metaOnly: '1' }
    for (let i = 0; i < LIMIT_DEFAULTS.history.rateLimitPerMinute; i++) {
      await historyHandler!({ ip: '10.1.1.1' })
    }
    const event: { ip: string, headers?: Record<string, unknown> } = { ip: '10.1.1.1' }
    await expect(historyHandler!(event)).rejects.toMatchObject({ statusCode: 429 })
    expect(event.headers?.['Retry-After']).toBeGreaterThan(0)
    await expect(historyHandler!({ ip: '10.1.1.2' })).resolves.toMatchObject({ snapshotCount: 3 })
    historyRateLimiter.reset()
  })

  it('serves repeated requests within one snapshot bucket from the cache until a new snapshot arrives', async () => {
    historyRateLimiter.reset()
    const league = 'Test-History-Cache'
    const nowBucket = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
    await appendSnapshot({ t: nowBucket - 2 * HOUR_MS, league, type: 'Currency', rates: { divine: 1, chaos: 0.01 } })
    await appendSnapshot({ t: nowBucket - HOUR_MS, league, type: 'Currency', rates: { divine: 1, chaos: 0.02 } })
    const query = (since: number) => {
      currentQuery = { league, type: 'Currency', target: 'divine', ids: 'chaos', since: String(since), resolution: '60' }
      return historyHandler!({})
    }
    const first = await query(nowBucket - 3 * HOUR_MS + 60_000)
    const second = await query(nowBucket - 3 * HOUR_MS + 59 * 60_000)
    expect(second).toBe(first)
    expect(first.points.chaos?.map(point => point.t)).toEqual([nowBucket - 2 * HOUR_MS, nowBucket - HOUR_MS])
    expect(await query(nowBucket - 4 * HOUR_MS + 60_000)).not.toBe(first)

    await appendSnapshot({ t: nowBucket, league, type: 'Currency', rates: { divine: 1, chaos: 0.03 } })
    const third = await query(nowBucket - 3 * HOUR_MS + 60_000)
    expect(third).not.toBe(first)
    expect(third.points.chaos).toHaveLength(3)
    expect(third.snapshotCount).toBe(3)
    historyRateLimiter.reset()
  })

  it('counts requests by the stored values they read, cached ones and short ranges only once', async () => {
    const league = 'Test-History-Cost'
    const nowBucket = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
    const ids = Array.from({ length: 100 }, (_, i) => `item-${i}`)
    const rates = Object.fromEntries(ids.map((id, i) => [id, i + 1]))
    for (let i = 599; i >= 0; i--) await appendSnapshot({ t: nowBucket - i * HOUR_MS, league, type: 'Currency', rates: { divine: 1, ...rates } })
    const query = (requested: string[], extra: Record<string, string> = {}, ip = '10.2.0.1') => {
      currentQuery = { league, type: 'Currency', target: 'divine', ids: requested.join(','), ...extra }
      return historyHandler!({ ip })
    }
    /** Requests of a client that are left in this minute. */
    const left = (ip: string) => {
      let count = 0
      while (historyRateLimiter.hit(ip).ok) count++
      return count
    }
    const max = LIMIT_DEFAULTS.history.rateLimitPerMinute

    historyRateLimiter.reset()
    // 600 snapshots x 100 ids = 60,000 values, two more than a normal request.
    const response = await query(ids)
    expect(response.points['item-99']).toHaveLength(600)
    expect(response.points['item-99']!.map(point => point.t)).toEqual(Array.from({ length: 600 }, (_, i) => nowBucket - (599 - i) * HOUR_MS))
    expect(left('10.2.0.1')).toBe(max - 3)
    await query(ids, {}, '10.2.0.2')
    expect(left('10.2.0.2')).toBe(max - 1)
    await query(ids, { since: String(nowBucket - 23 * HOUR_MS) }, '10.2.0.3')
    expect(left('10.2.0.3')).toBe(max - 1)
    await query(ids.slice(0, 5), {}, '10.2.0.4')
    expect(left('10.2.0.4')).toBe(max - 1)
    historyRateLimiter.reset()
  }, 30_000)

  it('lets other work run during a large read', async () => {
    historyRateLimiter.reset()
    currentQuery = { league: 'Test-History-Cost', type: 'Currency', target: 'divine', ids: Array.from({ length: 100 }, (_, i) => `item-${i}`).join(','), resolution: '240' }
    let turns = 0
    let done = false
    const count = () => {
      if (done) return
      turns++
      setImmediate(count)
    }
    setImmediate(count)
    await historyHandler!({ ip: '10.2.0.5' })
    done = true
    expect(turns).toBeGreaterThan(5)
    historyRateLimiter.reset()
  })
})
