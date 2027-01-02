import { describe, expect, it } from 'vitest'
import { gunzipSync } from 'node:zlib'
import type { AppConfigResponse, ExchangeApiResponse, GggArbitrageResponse, HistoryApiResponse, ItemListResponse, MarketApiResponse, MoversApiResponse, PoeLeague, RateLimitStatusResponse, ServerInfoResponse, TrackedItemsResponse } from '~~/shared/types/poe'
import { buildTradeSearchBody } from '~~/shared/utils/tradeQuery'
import { DemoApiError, handleDemoApiRequest } from '~/demo/demoApi'
import { demoFixtureIndex, loadDemoFixtureCategory } from '~/demo/fixture'
import { ARBITRAGE_CURRENCIES, ARBITRAGE_DEFAULTS, filterArbitrageRows, mainRate } from '~/utils/arbitrage'
import { arbitrageIssues } from '~/utils/arbitrageMarket'

const CTX = { seed: 1234, appVersion: '1.2.3' }

describe('demo build api', () => {
  it('reports a demo-only feature config and the fixture league', async () => {
    const config = await handleDemoApiRequest('config', new URLSearchParams(), CTX) as AppConfigResponse
    expect(config).toMatchObject({ tradeEnabled: true, serverInfoEnabled: true, gggExchangeEnabled: true })
    const leagues = await handleDemoApiRequest('leagues', new URLSearchParams(), CTX) as PoeLeague[]
    expect(leagues).toEqual([demoFixtureIndex.league])
  })

  it('ships a fixture with Currency data for every listed type', async () => {
    expect(demoFixtureIndex.types).toContain('Currency')
    for (const type of demoFixtureIndex.types) {
      const category = await loadDemoFixtureCategory(type)
      expect(category?.lines.length, type).toBeGreaterThan(0)
    }
  })

  it('serves fixture exchange data with sparklines from the demo model', async () => {
    const query = new URLSearchParams({ league: demoFixtureIndex.league.id, type: 'Currency' })
    const exchange = await handleDemoApiRequest('exchange', query, CTX) as ExchangeApiResponse
    expect(exchange.type).toBe('Currency')
    expect(exchange.lines.length).toBeGreaterThan(0)
    for (const line of exchange.lines) {
      expect(line.sparkline?.data).toHaveLength(8)
    }
  })

  it('generates history consistent with the exchange sparkline', async () => {
    const league = demoFixtureIndex.league.id
    const exchange = await handleDemoApiRequest('exchange', new URLSearchParams({ league, type: 'Currency' }), CTX) as ExchangeApiResponse
    const line = exchange.lines.find(l => l.id !== 'divine')!
    const history = await handleDemoApiRequest('history', new URLSearchParams({ league, type: 'Currency', target: exchange.core.primary, ids: line.id }), CTX) as HistoryApiResponse
    const points = history.points[line.id]!
    expect(points.at(-1)!.v).toBeCloseTo(line.primaryValue, 4)
    const weekAgo = points[points.length - 1 - 7 * 24]!.v
    expect((points.at(-1)!.v / weekAgo - 1) * 100).toBeCloseTo(line.sparkline!.totalChange, 2)
  })

  it('serves movers consistent with the history', async () => {
    const league = demoFixtureIndex.league.id
    const movers = await handleDemoApiRequest('movers', new URLSearchParams({ league, type: 'Currency', range: '24h' }), CTX) as MoversApiResponse
    const history = await handleDemoApiRequest('history', new URLSearchParams({ league, type: 'Currency', target: 'divine', ids: 'chaos' }), CTX) as HistoryApiResponse
    expect(movers).toMatchObject({ league, type: 'Currency', range: '24h' })
    expect(movers.end!.rates.chaos! / movers.end!.rates.divine!).toBeCloseTo(history.points.chaos!.at(-1)!.v, 4)
    expect(movers.start!.t).toBeLessThan(movers.end!.t)
    await expect(handleDemoApiRequest('movers', new URLSearchParams({ league, type: 'Currency', range: '1y' }), CTX)).rejects.toBeInstanceOf(DemoApiError)
  })

  it('lists the items of every fixture category', async () => {
    const league = demoFixtureIndex.league.id
    const { items } = await handleDemoApiRequest('items', new URLSearchParams({ league }), CTX) as ItemListResponse
    expect([...new Set(items.map(item => item.type))].sort()).toEqual([...demoFixtureIndex.types, 'TrackedItems'].sort())
    expect(items.every(item => item.id && item.name)).toBe(true)
    await expect(handleDemoApiRequest('items', new URLSearchParams({ league: 'x' }), CTX)).rejects.toBeInstanceOf(DemoApiError)
  })

  it('serves a market overview of every fixture category', async () => {
    const league = demoFixtureIndex.league.id
    const market = await handleDemoApiRequest('market', new URLSearchParams({ league, range: '24h' }), CTX) as MarketApiResponse
    const ok = market.categories.filter(category => category.status === 'ok').map(category => category.type)
    expect(ok).toEqual(expect.arrayContaining([...demoFixtureIndex.types, 'TrackedItems']))
    expect(market.items.length).toBeGreaterThan(0)
    expect(market.items.every(item => item.value > 0)).toBe(true)
    expect(market.items.some(item => item.startValue !== undefined)).toBe(true)
    expect(market.references.Currency?.end.divine).toBeGreaterThan(0)
    await expect(handleDemoApiRequest('market', new URLSearchParams({ league, range: '1y' }), CTX)).rejects.toBeInstanceOf(DemoApiError)
  })

  it('serves made-up exchange hours for the arbitrage page', async () => {
    const league = demoFixtureIndex.league.id
    const load = async (params: Record<string, string>, seed = 1234) => await handleDemoApiRequest('ggg-exchange/arbitrage', new URLSearchParams({ league, ...params }), { ...CTX, seed }) as GggArbitrageResponse
    for (const base of ARBITRAGE_CURRENCIES) {
      const result = await load({ base, window: '3' })
      expect(result).toMatchObject({ status: 'ok', base, windowHours: 3, windows: 6, statsHours: 24 })
      expect(result.rows.every(row => row.direct > 0 && row.indirect > 0 && row.id && row.type)).toBe(true)
      const unit = base === 'exalted' ? 1 : mainRate(result.reference!, 'exalted', base)!
      const rows = filterArbitrageRows(result.rows, { ...ARBITRAGE_DEFAULTS, minVolume: 500 * unit, minPrice: unit })
      const plausible = rows.filter(row => !arbitrageIssues(row, ARBITRAGE_DEFAULTS, result.statsHours).length)
      expect(plausible.length, base).toBeGreaterThan(30)
      expect(plausible.length, base).toBeLessThan(rows.length)
      const gains = plausible.map(row => Math.abs(row.deviation)).sort((a, b) => a - b)
      expect(gains[gains.length >> 1], base).toBeLessThan(30)
    }
    const digest = (result: GggArbitrageResponse) => result.rows.reduce((sum, row) => sum + row.deviation, 0)
    const first = digest(await load({ window: '3' }))
    await load({ window: '24' })
    expect(digest(await load({ window: '3' }))).toBe(first)
    expect(digest(await load({ window: '3' }, 99))).not.toBe(first)
    await expect(load({ base: 'mirror' })).rejects.toMatchObject({ statusCode: 400 })
    await expect(load({ window: '5' })).rejects.toMatchObject({ statusCode: 400 })
  })

  it('rejects unknown leagues, categories and routes', async () => {
    await expect(handleDemoApiRequest('exchange', new URLSearchParams({ league: 'Other', type: 'Currency' }), CTX)).rejects.toBeInstanceOf(DemoApiError)
    await expect(handleDemoApiRequest('exchange', new URLSearchParams({ league: demoFixtureIndex.league.id, type: 'NotAType' }), CTX)).rejects.toMatchObject({ statusCode: 404 })
    await expect(handleDemoApiRequest('unknown', new URLSearchParams(), CTX)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('serves demo tracked items as profiles and as a TrackedItems category with history', async () => {
    const league = demoFixtureIndex.league.id
    const { items } = await handleDemoApiRequest('tracked-items', new URLSearchParams(), CTX) as TrackedItemsResponse
    expect(items.length).toBeGreaterThan(0)
    const exchange = await handleDemoApiRequest('exchange', new URLSearchParams({ league, type: 'TrackedItems' }), CTX) as ExchangeApiResponse
    expect(exchange.lines.map(line => line.id)).toEqual(items.map(item => item.id))
    for (const line of exchange.lines) {
      expect(line.primaryValue).toBeGreaterThan(0)
      expect(line.listingCount).toBeGreaterThan(0)
      expect(line.tradeUrl).toContain(`/trade2/search/poe2/${encodeURIComponent(demoFixtureIndex.sourceLeague)}/`)
    }
    const query = JSON.parse(gunzipSync(Buffer.from(exchange.lines[0]!.tradeUrl!.split('/').at(-1)!, 'base64url')).toString('utf8'))
    expect(query).toEqual(buildTradeSearchBody(items[0]!).query)
    const id = items[0]!.id
    const history = await handleDemoApiRequest('history', new URLSearchParams({ league, type: 'TrackedItems', target: 'divine', ids: id }), CTX) as HistoryApiResponse
    expect(history.points[id]!.at(-1)!.v).toBeCloseTo(exchange.lines[0]!.primaryValue, 3)
  })

  it('reports a made-up rate limit status with an hour of activity', async () => {
    const status = await handleDemoApiRequest('server-info/rate-limits', new URLSearchParams(), CTX) as RateLimitStatusResponse
    expect(status.activity.buckets).toHaveLength(60)
    expect(status.upstream.hosts.map(host => host.status)).toEqual(['free', 'busy', 'free'])
    expect(status.trade.cooldownUntil).toBeGreaterThan(status.generatedAt)
  })

  it('is always up to date', async () => {
    expect(await handleDemoApiRequest('server-info/update', new URLSearchParams(), CTX)).toMatchObject({ state: 'current', latest: { version: '1.2.3' } })
  })

  it('reports plausible server info with diagnostics, retry queue and timelines', async () => {
    const info = await handleDemoApiRequest('server-info', new URLSearchParams(), CTX) as ServerInfoResponse
    expect(info.version).toBe('1.2.3')
    expect(info.trackedItems.items.length).toBeGreaterThan(0)
    expect(info.diagnostics.exchange?.status).toBe('success')
    expect(info.diagnostics.trade?.status).toBe('partial')
    expect(info.diagnostics.retryQueue.trade).toHaveLength(1)
    for (const item of [...info.diagnostics.timeline.exchange, ...info.diagnostics.timeline.trade]) {
      expect(item.buckets).toHaveLength(24)
    }
    const statuses = new Set(info.diagnostics.timeline.trade.flatMap(item => item.buckets.map(bucket => bucket.status)))
    expect(statuses).toEqual(new Set(['success', 'failed', 'pending']))
  })
})
