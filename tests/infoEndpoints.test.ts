import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppConfigResponse, RateLimitStatusResponse, ServerInfoResponse } from '~~/shared/types/poe'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'
import { trackedItemsTemplateIds } from './helpers/trackedItemsTemplate'

const db = useTempDatabase('info-endpoints')
const runtime = {
  public: { appVersion: '9.8.7' },
  contact: 'operator@example.com',
  exchangeProvider: 'poe2scout',
  demo: { enabled: true as unknown },
  serverInfo: { enabled: true as unknown },
  snapshot: { leagues: 'Rise, Standard', types: 'Currency,Bogus,Runes', intervalMinutes: 30, retentionDays: 90 },
  trade: { enabled: true as unknown, searchEnabled: 'false' as unknown, itemIntervalMinutes: 120, itemsConfig: join(db.dir, 'tracked-items.json') }
}
installNitroGlobals(runtime)

const serverInfo = (await import('~~/server/api/server-info.get')).default as unknown as () => Promise<ServerInfoResponse>
const appConfig = (await import('~~/server/api/config.get')).default as unknown as () => Promise<AppConfigResponse>
const rateLimits = (await import('~~/server/api/server-info/rate-limits.get')).default as unknown as (event?: unknown) => Promise<RateLimitStatusResponse>
const { incCounter, resetMetricsForTests } = await import('~~/server/utils/metrics')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.UTC(2026, 11, 17, 10, 10, 0))
  runtime.serverInfo.enabled = true
  runtime.trade.enabled = true
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('GET /api/config', () => {
  it('reports feature flags, with trade search depending on trade', async () => {
    expect(await appConfig()).toEqual({
      exchangeProvider: 'poe2scout',
      demoEnabled: true,
      tradeEnabled: true,
      tradeSearchEnabled: false,
      tradeIntervalMinutes: 120,
      tradePriceMethod: 'trimmed',
      tradePriceSampleSize: 20,
      tradeMinListingAgeSeconds: 30,
      serverInfoEnabled: true,
      serverInfoAccess: 'public',
      gggExchangeEnabled: true,
      exchangeCacheMinutes: 10,
      recording: { leagues: ['Rise', 'Standard'], types: ['Currency', 'Runes', 'TrackedItems'], weekCovered: { Rise: [], Standard: [] }, autoLeague: false, intervalMinutes: 30 }
    })
    runtime.trade.enabled = 'false'
    runtime.serverInfo.enabled = 'off'
    expect(await appConfig()).toMatchObject({ tradeEnabled: false, tradeSearchEnabled: false, serverInfoEnabled: false, recording: { types: ['Currency', 'Runes'] } })
  })
})

describe('GET /api/server-info', () => {
  it('returns 404 when disabled', async () => {
    runtime.serverInfo.enabled = false
    await expect(serverInfo()).rejects.toMatchObject({ statusCode: 404 })
  })

  it('summarizes config, tracked items, diagnostics and next runs', async () => {
    const info = await serverInfo()
    expect(JSON.stringify(info)).not.toContain('operator@example.com')
    expect(info).toMatchObject({
      version: '9.8.7',
      contact: 'set',
      provider: 'poe2scout',
      demoEnabled: true,
      tradeEnabled: true,
      tradeSearchEnabled: false,
      snapshots: { intervalMinutes: 30, retentionDays: 90, leagues: ['Rise', 'Standard'], types: ['Currency', 'Runes'] },
      trackedItems: { intervalMinutes: 120, configPath: join(db.dir, 'tracked-items.json') },
      diagnostics: { exchange: null, trade: null },
      nextRuns: { exchange: Date.UTC(2026, 11, 17, 10, 30, 0), trade: Date.UTC(2026, 11, 17, 12, 0, 0) },
      serverTime: Date.now()
    })
    expect(info.trackedItems.items.map(item => item.id)).toEqual(trackedItemsTemplateIds())
    expect(info.snapshots.typesConfig).toEqual(['Currency', 'Bogus', 'Runes'])
    expect(info.snapshots.budget).toMatchObject({ leagueCount: 2, typeCount: 2, requestsPerRun: 4, estimatedRunMs: 15_000, intervalMs: 30 * 60_000, status: 'ok', interactive: { requestLimit: 8 } })
  })

  it('omits tracked items and the trade schedule when trade is disabled', async () => {
    runtime.trade.enabled = false
    const info = await serverInfo()
    expect(info.trackedItems.items).toEqual([])
    expect(info.nextRuns.trade).toBeNull()
  })
})

describe('GET /api/server-info database size', () => {
  it('reports the size of the active database', async () => {
    const { databaseSize } = await serverInfo()
    expect(databaseSize).not.toBeNull()
    expect(databaseSize).toMatchObject({ snapshotCount: 0, projectedBytes: null, retentionDays: 90 })
    expect(databaseSize!.totalBytes).toBeGreaterThan(0)
    if (process.env.TEST_DATABASE === 'postgres') {
      expect(databaseSize).toMatchObject({ walBytes: null, freeBytes: null })
      expect(databaseSize!.tables.map(table => table.name)).toContain('snapshots')
      expect(databaseSize!.tables.every(table => table.bytes > 0)).toBe(true)
    } else {
      expect(databaseSize!.walBytes).toBeGreaterThanOrEqual(0)
      expect(databaseSize!.freeBytes).toBeGreaterThanOrEqual(0)
      expect(databaseSize!.tables).toEqual([])
    }
  })
})

describe('rate limit status endpoint', () => {
  it('returns limiter state, cache hit counters and an hour of activity', async () => {
    resetMetricsForTests()
    incCounter('poe2_dash_history_cache_total', { result: 'hit' }, 3)
    incCounter('poe2_dash_history_cache_total', { result: 'miss' })
    incCounter('poe2_dash_exchange_requests_total', {}, 10)
    incCounter('poe2_dash_exchange_upstream_fetches_total', {}, 2)

    const status = await rateLimits({})
    expect(status.generatedAt).toBe(Date.UTC(2026, 11, 17, 10, 10, 0))
    expect(status.caches.history).toMatchObject({ hits: 3, misses: 1 })
    expect(status.caches.exchange).toEqual({ requests: 10, upstreamFetches: 2 })
    expect(status.activity.buckets).toHaveLength(60)
    expect(status.trade.enabled).toBe(true)
    expect(status.trade.search.enabled).toBe(false)
    expect(status.upstream.interactiveLimit).toBe(8)
  })

  it('returns 404 when server info is disabled', async () => {
    runtime.serverInfo.enabled = false
    await expect(rateLimits({})).rejects.toMatchObject({ statusCode: 404 })
  })
})
