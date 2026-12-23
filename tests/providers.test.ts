import { beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals } from './helpers/nitro'

const responses = new Map<string, unknown>()
const fetchUpstreamJson = vi.fn(async (url: string, _opts?: { userAgent?: string }) => {
  for (const [pattern, body] of responses) {
    if (url.includes(pattern)) return body
  }
  return null
})

vi.mock('~~/server/utils/upstreamFetch', () => ({
  fetchUpstreamJson: (url: string, opts?: { userAgent?: string }) => fetchUpstreamJson(url, opts)
}))

const runtime: Record<string, unknown> = { public: { appVersion: '2.3.4' }, exchangeProvider: 'poe.ninja' }
installNitroGlobals(runtime)

const { poeNinjaProvider } = await import('~~/server/utils/providers/poeNinja')
const { poe2scoutProvider, fetchCurrentLeagueNames, pickPrimaryCurrentLeague } = await import('~~/server/utils/providers/poe2scout')
const { getExchangeProvider, resolveExchangeProviderName } = await import('~~/server/utils/providers')

beforeEach(() => {
  responses.clear()
  fetchUpstreamJson.mockClear()
  runtime.exchangeProvider = 'poe.ninja'
})

function calledUrls(): string[] {
  return fetchUpstreamJson.mock.calls.map(call => call[0])
}

describe('provider selection', () => {
  it('falls back to poe.ninja for unknown provider names', () => {
    expect(resolveExchangeProviderName('poe2scout')).toBe('poe2scout')
    expect(resolveExchangeProviderName('')).toBe('poe.ninja')
    expect(resolveExchangeProviderName('nope')).toBe('poe.ninja')
    runtime.exchangeProvider = 'poe2scout'
    expect(getExchangeProvider().name).toBe('poe2scout')
  })
})

describe('poe.ninja provider', () => {
  it('maps leagues and sends the versioned user agent', async () => {
    responses.set('/leagues', [{ id: 'abyss', name: 'Rise of the Abyssal', url: 'abyss', realm: 'poe2', extra: true }])
    await expect(poeNinjaProvider.fetchLeagues()).resolves.toEqual([
      { id: 'abyss', name: 'Rise of the Abyssal', url: 'abyss', realm: 'poe2' }
    ])
    expect(fetchUpstreamJson.mock.calls[0]?.[1]).toEqual({ userAgent: 'poe2-currency-dash/2.3.4 (self-hosted dashboard; +https://github.com/borsTiHD/poe2-currency-dash)' })
  })

  it('passes exchange overviews through and encodes the league', async () => {
    const overview = {
      core: { items: [{ id: 'divine', name: 'Divine Orb' }], rates: { exalted: 400 }, primary: 'divine', secondary: 'exalted' },
      lines: [{ id: 'exalted', primaryValue: 0.0025 }],
      items: [{ id: 'exalted', name: 'Exalted Orb' }]
    }
    responses.set('/exchange/current/overview', overview)
    const result = await poeNinjaProvider.fetchExchange('Rise of the Abyssal', 'Currency')
    expect(calledUrls()[0]).toBe('https://poe.ninja/poe2/api/economy/exchange/current/overview?league=Rise%20of%20the%20Abyssal&type=Currency')
    expect(result).toEqual({ ...overview, sparklineWindowHours: 168 })
  })

  it('adds the price 7 days ago to the seven daily points of a trend', async () => {
    const trend = (data: Array<number | null>) => ({ totalChange: 7, data })
    responses.set('/exchange/current/overview', {
      lines: [
        { id: 'a', primaryValue: 1, sparkline: trend([1, 2, 3, 4, 5, 6, 7]) },
        { id: 'fresh', primaryValue: 1, sparkline: trend([null, null, 3, 4, 5, 6, 7]) },
        { id: 'short', primaryValue: 1, sparkline: trend([6, 7]) }
      ]
    })
    const exchange = await poeNinjaProvider.fetchExchange('L', 'Runes')
    expect(exchange.lines.map(line => line.sparkline?.data)).toEqual([
      [0, 1, 2, 3, 4, 5, 6, 7],
      [null, null, null, 3, 4, 5, 6, 7],
      [6, 7]
    ])

    // Stash trends start with 0 % six days ago, so the day before stays open and both line up.
    responses.set('/stash/current/item/overview', {
      lines: [{ detailsId: 'u', primaryValue: 1, sparkLine: trend([0, 2, 3, 4, 5, 6, 7]) }]
    })
    const stash = await poeNinjaProvider.fetchExchange('L', 'UniqueWeapons')
    expect(stash.lines[0]!.sparkline?.data).toEqual([null, 0, 2, 3, 4, 5, 6, 7])
  })

  it('returns an empty overview for unknown leagues (empty body)', async () => {
    await expect(poeNinjaProvider.fetchExchange('Unknown', 'Runes')).resolves.toEqual({
      core: { items: [], rates: {}, primary: '', secondary: undefined },
      lines: [],
      items: [],
      sparklineWindowHours: 168
    })
  })

  it('normalizes unique stash lines and drops invalid ones', async () => {
    responses.set('/stash/current/item/overview', {
      core: { rates: { exalted: 400 }, primary: 'divine' },
      lines: [
        {
          id: 1,
          detailsId: 'headhunter-leather-belt',
          name: 'Headhunter',
          baseType: 'Leather Belt',
          category: 'belt',
          primaryValue: 12.5,
          listingCount: 4,
          corrupted: true,
          levelRequired: 40,
          icon: 'https://icon',
          sparkLine: { totalChange: 5, data: [0, null, 'x', 5] }
        },
        { id: 2, name: 'No price' },
        { name: 'No id', primaryValue: 1 },
        { id: 3, itemId: 'fallback-item', primaryValue: 0.5, listingCount: Number.NaN, corrupted: false }
      ]
    })
    const result = await poeNinjaProvider.fetchExchange('L', 'UniqueAccessories')
    expect(calledUrls()[0]).toContain('/stash/current/item/overview?league=L&type=UniqueAccessories')
    expect(result.lines).toEqual([
      {
        id: 'headhunter-leather-belt',
        primaryValue: 12.5,
        name: 'Headhunter',
        image: 'https://icon',
        category: 'belt',
        detailsId: 'headhunter-leather-belt',
        baseType: 'Leather Belt',
        variant: undefined,
        listingCount: 4,
        corrupted: true,
        levelRequired: 40,
        sparkline: { totalChange: 5, data: [0, null, null, 5] }
      },
      expect.objectContaining({ id: 'fallback-item', name: 'fallback-item', listingCount: undefined, corrupted: undefined, sparkline: undefined })
    ])
    expect(result.items.map(item => item.id)).toEqual(['headhunter-leather-belt', 'fallback-item'])
    expect(result.core).toMatchObject({ primary: 'divine', rates: { exalted: 400 } })
  })
})

describe('poe2scout provider', () => {
  it('maps leagues, current flags and picks the non-hardcore current league', async () => {
    responses.set('/poe2/Leagues', [
      { Value: 'HC Rise', IsCurrent: true },
      { Value: 'Rise', IsCurrent: true },
      { Value: 'Standard', IsCurrent: false },
      { Value: '' }
    ])
    await expect(poe2scoutProvider.fetchLeagues()).resolves.toEqual([
      { id: 'HC Rise', name: 'HC Rise', isCurrent: true },
      { id: 'Rise', name: 'Rise', isCurrent: true },
      { id: 'Standard', name: 'Standard', isCurrent: false }
    ])
    const current = await fetchCurrentLeagueNames()
    expect(current).toEqual(['HC Rise', 'Rise'])
    expect(pickPrimaryCurrentLeague(current)).toBe('Rise')
    expect(pickPrimaryCurrentLeague(['Hardcore Rise'])).toBe('Hardcore Rise')
    expect(pickPrimaryCurrentLeague([])).toBeUndefined()
  })

  it('builds currency lines, percent sparklines from price logs and typical rates', async () => {
    responses.set('/Currencies/ByCategory?category=currency', {
      Pages: 1,
      Items: [
        {
          ApiId: 'divine',
          Text: 'Divine Orb',
          IconUrl: 'https://divine',
          CategoryApiId: 'currency',
          CurrentPrice: '400',
          PriceLogs: [{ Price: 380 }, null, { Price: 0 }, { Price: 200 }]
        },
        { ApiId: 'exalted', Text: 'Exalted Orb', CurrentPrice: 1, PriceLogs: [] },
        { ApiId: 'chaos', Text: 'Chaos Orb', CurrentPrice: 5 },
        { ApiId: 'broken', Text: 'Broken', CurrentPrice: 0 }
      ]
    })
    const result = await poe2scoutProvider.fetchExchange('Rise League', 'Currency')

    expect(calledUrls()).toEqual([
      'https://api.poe2scout.com/poe2/Leagues/Rise%20League/Currencies/ByCategory?category=currency&perPage=250&page=1&dataPoints=8&frequencyHours=24'
    ])
    expect(result.core.primary).toBe('exalted')
    expect(result.core.rates).toEqual({ divine: 1 / 400, exalted: 1, chaos: 1 / 5 })
    expect(result.sparklineWindowHours).toBe(168)
    expect(result.items.map(item => item.id)).toEqual(['divine', 'exalted', 'chaos', 'broken'])
    expect(result.lines.map(line => line.id)).toEqual(['divine', 'exalted', 'chaos'])

    const divine = result.lines[0]!
    expect(divine.primaryValue).toBe(400)
    expect(divine.sparkline).toEqual({ totalChange: 100, data: [0, null, null, 90, 100] })
    expect(result.lines[1]!.sparkline).toEqual({ totalChange: 0, data: [0] })
  })

  it('follows pagination up to the reported page count', async () => {
    responses.set('page=1&', { Pages: 2, Items: [{ ApiId: 'a', Text: 'A', CurrentPrice: 1 }] })
    responses.set('page=2&', { Pages: 2, Items: [{ ApiId: 'b', Text: 'B', CurrentPrice: 2 }] })
    const result = await poe2scoutProvider.fetchExchange('L', 'Runes')
    const runeCalls = calledUrls().filter(url => url.includes('category=runes'))
    expect(runeCalls).toHaveLength(2)
    expect(result.lines.map(line => line.id)).toEqual(['a', 'b'])
  })

  it('loads Currency reference rates for other categories and maps uniques', async () => {
    responses.set('/Uniques/ByCategory?Category=accessory', {
      Pages: 1,
      Items: [
        {
          UniqueItemId: 77,
          Name: 'Headhunter',
          Text: 'Headhunter Leather Belt',
          Type: 'Leather Belt',
          IconUrl: 'https://hh',
          CategoryApiId: 'accessory',
          CurrentPrice: 5000,
          CurrentQuantity: '3',
          PriceLogs: [{ Price: 4000 }]
        },
        { ItemId: 78, Text: 'Meta base', ItemMetadata: { base_type: 'Gold Ring' }, CurrentPrice: 10 },
        { Name: 'No id', CurrentPrice: 1 }
      ]
    })
    responses.set('/Currencies/ByCategory?category=currency', {
      Pages: 1,
      Items: [{ ApiId: 'divine', Text: 'Divine Orb', CurrentPrice: 400 }]
    })
    const result = await poe2scoutProvider.fetchExchange('L', 'UniqueAccessories')

    expect(result.core).toMatchObject({ primary: 'exalted', rates: { divine: 1 / 400, exalted: 1 } })
    expect(result.lines).toEqual([
      {
        id: '77',
        primaryValue: 5000,
        name: 'Headhunter',
        image: 'https://hh',
        category: 'accessory',
        detailsId: 'Headhunter Leather Belt',
        baseType: 'Leather Belt',
        listingCount: 3,
        sparkline: { totalChange: 25, data: [0, 25] }
      },
      expect.objectContaining({ id: '78', name: 'Meta base', baseType: 'Gold Ring', listingCount: undefined })
    ])
    expect(result.items.map(item => item.id)).toEqual(['77', '78'])
  })
})
