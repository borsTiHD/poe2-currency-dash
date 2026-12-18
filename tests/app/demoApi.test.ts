import { describe, expect, it } from 'vitest'
import type { AppConfigResponse, ExchangeApiResponse, HistoryApiResponse, PoeLeague } from '~~/shared/types/poe'
import { DemoApiError, handleDemoApiRequest } from '~/demo/demoApi'
import { demoFixtureIndex, loadDemoFixtureCategory } from '~/demo/fixture'

const SEED = 1234

describe('demo build api', () => {
  it('reports a demo-only feature config and the fixture league', async () => {
    const config = await handleDemoApiRequest('config', new URLSearchParams(), SEED) as AppConfigResponse
    expect(config).toMatchObject({ demoEnabled: true, tradeEnabled: false, tradeSearchEnabled: false, serverInfoEnabled: false })
    const leagues = await handleDemoApiRequest('leagues', new URLSearchParams(), SEED) as PoeLeague[]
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
    const exchange = await handleDemoApiRequest('exchange', query, SEED) as ExchangeApiResponse
    expect(exchange.type).toBe('Currency')
    expect(exchange.lines.length).toBeGreaterThan(0)
    for (const line of exchange.lines) {
      expect(line.sparkline?.data).toHaveLength(8)
    }
  })

  it('generates history consistent with the exchange sparkline', async () => {
    const league = demoFixtureIndex.league.id
    const exchange = await handleDemoApiRequest('exchange', new URLSearchParams({ league, type: 'Currency' }), SEED) as ExchangeApiResponse
    const line = exchange.lines.find(l => l.id !== 'divine')!
    const history = await handleDemoApiRequest('history', new URLSearchParams({ league, type: 'Currency', target: exchange.core.primary, ids: line.id }), SEED) as HistoryApiResponse
    const points = history.points[line.id]!
    expect(points.at(-1)!.v).toBeCloseTo(line.primaryValue, 4)
    const weekAgo = points[points.length - 1 - 7 * 24]!.v
    expect((points.at(-1)!.v / weekAgo - 1) * 100).toBeCloseTo(line.sparkline!.totalChange, 2)
  })

  it('rejects unknown leagues, categories and routes', async () => {
    await expect(handleDemoApiRequest('exchange', new URLSearchParams({ league: 'Other', type: 'Currency' }), SEED)).rejects.toBeInstanceOf(DemoApiError)
    await expect(handleDemoApiRequest('exchange', new URLSearchParams({ league: demoFixtureIndex.league.id, type: 'TrackedItems' }), SEED)).rejects.toMatchObject({ statusCode: 404 })
    await expect(handleDemoApiRequest('trade/search', new URLSearchParams(), SEED)).rejects.toMatchObject({ statusCode: 404 })
  })
})
