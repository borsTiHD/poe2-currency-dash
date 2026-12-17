import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryApiResponse } from '~~/shared/types/poe'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('demo-db')
const originalDemoPath = process.env.NUXT_DEMO_DATABASE_PATH
process.env.NUXT_DEMO_DATABASE_PATH = join(db.dir, 'demo.sqlite')

let query: Record<string, unknown> = {}
const runtime = { demo: { enabled: true as unknown }, snapshot: { intervalMinutes: 60, retentionDays: 125 } }
installNitroGlobals(runtime, () => query)

const { readDemoHistory } = await import('~~/server/utils/demoDb')
const { resolveDemoEnabled } = await import('~~/server/utils/demoConfig')
const historyHandler = (await import('~~/server/api/history.get')).default as unknown as (event: unknown) => Promise<HistoryApiResponse>

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const BASE_TIME = Date.UTC(2026, 11, 17, 10, 30, 0)
const BASE_BUCKET = Date.UTC(2026, 11, 17, 10, 0, 0)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(BASE_TIME)
  runtime.demo.enabled = true
  query = {}
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(() => {
  if (originalDemoPath === undefined) Reflect.deleteProperty(process.env, 'NUXT_DEMO_DATABASE_PATH')
  else process.env.NUXT_DEMO_DATABASE_PATH = originalDemoPath
  db.cleanup()
})

describe('demo history', () => {
  it('seeds 120 days of hourly synthetic snapshots ending at the current bucket', async () => {
    const { meta, snapshots, intervalMinutes } = await readDemoHistory('Currency')
    expect(intervalMinutes).toBe(60)
    expect(meta.count).toBe(120 * 24 + 1)
    expect(meta.availableTo).toBe(BASE_BUCKET)
    expect(meta.availableFrom).toBe(BASE_BUCKET - 120 * DAY_MS)
    expect(snapshots).toHaveLength(meta.count)
    for (const snap of snapshots.slice(0, 5)) {
      expect(snap.rates.divine).toBeGreaterThan(0)
      expect(snap.volumes?.divine).toBeGreaterThan(0)
    }
  })

  it('supports metaOnly and since filters', async () => {
    const metaOnly = await readDemoHistory('Currency', undefined, true)
    expect(metaOnly.snapshots).toEqual([])
    expect(metaOnly.meta.count).toBe(120 * 24 + 1)

    const recent = await readDemoHistory('Currency', BASE_BUCKET - 2 * HOUR_MS)
    expect(recent.snapshots.map(s => s.t)).toEqual([BASE_BUCKET - 2 * HOUR_MS, BASE_BUCKET - HOUR_MS, BASE_BUCKET])
  })

  it('synthesizes deterministic series for requested ids that are not in the base rates', async () => {
    const first = await readDemoHistory('Currency', BASE_BUCKET - HOUR_MS, false, ['made-up-item'])
    const second = await readDemoHistory('Currency', BASE_BUCKET - HOUR_MS, false, ['made-up-item'])
    expect(first.snapshots[0]?.rates['made-up-item']).toBeGreaterThan(0)
    expect(first.snapshots.map(s => s.rates['made-up-item'])).toEqual(second.snapshots.map(s => s.rates['made-up-item']))
  })

  it('appends new buckets and prunes old ones as time moves on, keeping the curve continuous', async () => {
    const before = await readDemoHistory('Currency', BASE_BUCKET)
    vi.setSystemTime(BASE_TIME + 3 * HOUR_MS)
    const { meta, snapshots } = await readDemoHistory('Currency', BASE_BUCKET)
    expect(meta.count).toBe(120 * 24 + 1)
    expect(meta.availableTo).toBe(BASE_BUCKET + 3 * HOUR_MS)
    expect(meta.availableFrom).toBe(BASE_BUCKET + 3 * HOUR_MS - 120 * DAY_MS)
    expect(snapshots[0]?.rates).toEqual(before.snapshots[0]?.rates)
    const divine = snapshots.map(s => s.rates.divine!)
    for (let i = 1; i < divine.length; i++) {
      expect(Math.abs(divine[i]! / divine[i - 1]! - 1)).toBeLessThan(0.2)
    }
  })

  it('is served by /api/history with demo=1 and rejected when demo mode is disabled', async () => {
    query = { league: 'any', type: 'Currency', target: 'divine', ids: 'exalted', demo: '1', since: String(BASE_BUCKET - HOUR_MS) }
    const response = await historyHandler({})
    expect(response.points.exalted?.length).toBeGreaterThan(0)
    expect(response.snapshotIntervalMinutes).toBe(60)

    runtime.demo.enabled = 'false'
    expect(resolveDemoEnabled()).toBe(false)
    await expect(historyHandler({})).rejects.toMatchObject({ statusCode: 403 })
  })
})
