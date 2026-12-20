import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppConfigResponse, ServerInfoResponse } from '~~/shared/types/poe'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'
import { trackedItemsTemplateIds } from './helpers/trackedItemsTemplate'

const db = useTempDatabase('info-endpoints')
const runtime = {
  public: { appVersion: '9.8.7' },
  exchangeProvider: 'poe2scout',
  demo: { enabled: true as unknown },
  serverInfo: { enabled: true as unknown },
  snapshot: { leagues: 'Rise, Standard', types: 'Currency,Bogus,Runes', intervalMinutes: 30, retentionDays: 90 },
  trade: { enabled: true as unknown, searchEnabled: 'false' as unknown, itemIntervalMinutes: 120, itemsConfig: join(db.dir, 'tracked-items.json'), userAgent: 'test' }
}
installNitroGlobals(runtime)

const serverInfo = (await import('~~/server/api/server-info.get')).default as unknown as () => Promise<ServerInfoResponse>
const appConfig = (await import('~~/server/api/config.get')).default as unknown as () => Promise<AppConfigResponse>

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
      exchangeCacheMinutes: 10,
      recording: { leagues: ['Rise', 'Standard'], types: ['Currency', 'Runes', 'TrackedItems'], autoLeague: false, intervalMinutes: 30 }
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
    expect(info).toMatchObject({
      version: '9.8.7',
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
