import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ItemListResponse, MarketApiResponse } from '~~/shared/types/poe'
import { appendSnapshot, recordSnapshotFromOverview } from '~~/server/utils/snapshotStore'
import { readItemCatalog, upsertItemCatalog } from '~~/server/utils/itemCatalog'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { installNitroGlobals, testStorage, useTempDatabase } from './helpers/nitro'

const HOUR_MS = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0)
const LEAGUE = 'Market-League'
const db = useTempDatabase('market-endpoint')
let query: Record<string, string> = {}
const runtime = {
  snapshot: { intervalMinutes: 60, retentionDays: 125, types: 'Currency,Runes,Essences,UniqueWeapons', leagues: `${LEAGUE},Empty-League,Backfill-League` },
  trade: { enabled: true, itemIntervalMinutes: 60 }
}
installNitroGlobals(runtime, () => query)

const handler = (await import('~~/server/api/market.get')).default as unknown as (event: unknown) => Promise<MarketApiResponse>
const itemsHandler = (await import('~~/server/api/items.get')).default as unknown as (event: unknown) => Promise<ItemListResponse>

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW - 20 * HOUR_MS)
  await recordSnapshotFromOverview(LEAGUE, 'Currency', [
    { id: 'divine', primaryValue: 1, name: 'Divine Orb', image: 'https://x/divine.png' },
    { id: 'exalted', primaryValue: 0.004 },
    { id: 'chaos', primaryValue: 0.02 }
  ], 'divine', {}, [{ id: 'exalted', name: 'Exalted Orb', image: 'https://x/exalted.png', category: 'Currency' }])
  vi.setSystemTime(NOW)
  await recordSnapshotFromOverview(LEAGUE, 'Currency', [
    { id: 'divine', primaryValue: 1, volumePrimaryValue: 500 },
    { id: 'exalted', primaryValue: 0.005, volumePrimaryValue: 300 },
    { id: 'chaos', primaryValue: 0.02 }
  ], 'divine', {}, [{ id: 'exalted', name: 'Exalted Orb', category: 'Currency' }])
  await recordSnapshotFromOverview(LEAGUE, 'Runes', [
    { id: 'iron-rune', primaryValue: 0.1, name: 'Iron Rune', category: '[Rune|Rune]' }
  ], 'divine', { exalted: 200, chaos: 50 })
  await recordSnapshotFromOverview(LEAGUE, 'UniqueWeapons', [
    { id: 'axe', primaryValue: 2, name: 'Axe', baseType: 'Hatchet', listingCount: 12 }
  ], 'divine', { exalted: 200, chaos: 50 })
  await appendSnapshot({ t: NOW - 10 * 24 * HOUR_MS, league: LEAGUE, type: 'Essences', rates: { divine: 1, ess: 0.2 } })
  await appendSnapshot({ t: NOW, league: LEAGUE, type: 'Fragments', rates: { divine: 1, frag: 0.3 } })
  await appendSnapshot({ t: NOW, league: LEAGUE, type: 'TrackedItems', rates: { divine: 1, exalted: 0.005, ring: 4 }, volumes: { ring: 33 } })
  await upsertItemCatalog(LEAGUE, 'TrackedItems', [{ id: 'ring', name: 'Ring', category: 'Tracked Item' }])
})

beforeEach(() => {
  historyRateLimiter.reset()
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('item catalog', () => {
  it('stores names from lines or items and keeps an existing icon', async () => {
    const catalog = await readItemCatalog(LEAGUE, 'Currency')
    expect(catalog.get('exalted')).toMatchObject({ name: 'Exalted Orb', image: 'https://x/exalted.png', category: 'Currency' })
    expect(catalog.get('divine')).toMatchObject({ name: 'Divine Orb', image: 'https://x/divine.png' })
    expect(catalog.get('chaos')?.name).toBe('chaos')
    expect((await readItemCatalog(LEAGUE, 'UniqueWeapons')).get('axe')).toMatchObject({ baseType: 'Hatchet', listingCount: 12 })
  })
})

describe('GET /api/market', () => {
  it('returns items of tracked categories with fresh snapshots', async () => {
    query = { league: LEAGUE, range: '24h' }
    const response = await handler({})
    expect(response).toMatchObject({ league: LEAGUE, range: '24h', intervalMinutes: 60 })
    const exalted = response.items.find(item => item.type === 'Currency' && item.id === 'exalted')
    expect(exalted).toMatchObject({ name: 'Exalted Orb', value: 0.005, startValue: 0.004, volume: 300 })
    const rune = response.items.find(item => item.id === 'iron-rune')
    expect(rune).toMatchObject({ type: 'Runes', name: 'Iron Rune', category: '[Rune|Rune]', value: 0.1 })
    expect(rune?.startValue).toBeUndefined()
    expect(response.items.find(item => item.id === 'axe')).toMatchObject({ baseType: 'Hatchet', listingCount: 12 })
    expect(response.items.find(item => item.id === 'ring')).toMatchObject({ type: 'TrackedItems', listingCount: 33 })
    expect(response.items.find(item => item.id === 'ring')?.volume).toBeUndefined()
  })

  it('drops injected typical reference rates outside the currency category', async () => {
    query = { league: LEAGUE, range: '24h' }
    const response = await handler({})
    expect(response.items.filter(item => item.type === 'Runes').map(item => item.id)).toEqual(['iron-rune'])
    expect(response.references.Runes?.end).toEqual({ divine: 1, exalted: 0.005, chaos: 0.02 })
    expect(response.references.Currency?.start).toEqual({ divine: 1, exalted: 0.004, chaos: 0.02 })
    expect(response.references.Runes?.start).toBeNull()
  })

  it('reports category status', async () => {
    query = { league: LEAGUE, range: '24h' }
    const response = await handler({})
    const status = Object.fromEntries(response.categories.map(category => [category.type, category.status]))
    expect(status.Currency).toBe('ok')
    expect(status.Essences).toBe('stale')
    expect(status.Fragments).toBe('untracked')
    expect(status.UniqueArmours).toBe('untracked')
    expect(status.TrackedItems).toBe('ok')
    expect(response.categories.find(category => category.type === 'Currency')).toMatchObject({
      latestAt: NOW,
      startAt: NOW - 20 * HOUR_MS,
      itemCount: 3
    })
    expect(response.items.some(item => item.type === 'Fragments' || item.type === 'Essences')).toBe(false)
  })

  it('treats tracked categories without snapshots as empty', async () => {
    query = { league: 'Empty-League', range: 'all' }
    const response = await handler({})
    expect(response.items).toEqual([])
    expect(response.categories.find(category => category.type === 'Currency')?.status).toBe('empty')
  })

  it('treats every category of a league that is not recorded as untracked', async () => {
    await appendSnapshot({ t: NOW, league: 'Other-League', type: 'Currency', rates: { divine: 1, exalted: 0.005 } })
    query = { league: 'Other-League', range: 'all' }
    const response = await handler({})
    expect(response.items).toEqual([])
    expect(new Set(response.categories.map(category => category.status))).toEqual(new Set(['untracked']))
  })

  it('labels items from a cached exchange response while the catalog is still empty', async () => {
    const league = 'Backfill-League'
    await appendSnapshot({ t: NOW, league, type: 'Currency', rates: { divine: 1, exalted: 0.005 } })
    testStorage.items.set(`/cache:nitro/handlers:poe2-exchange:exchangepoeninja${league.replace(/\W/g, '')}Currency.json`, {
      value: { body: { league, type: 'Currency', lines: [{ id: 'exalted', primaryValue: 0.005 }], items: [{ id: 'exalted', name: 'Exalted Orb' }] } }
    })
    query = { league, range: '24h' }
    const response = await handler({})
    expect(response.items.find(item => item.id === 'exalted')?.name).toBe('Exalted Orb')
    expect((await readItemCatalog(league, 'Currency')).get('exalted')?.name).toBe('Exalted Orb')
  })

  it('compares short ranges with the previous snapshot, at most one interval before the range start', async () => {
    const league = 'Backfill-League'
    await appendSnapshot({ t: NOW - HOUR_MS, league, type: 'Currency', rates: { divine: 1, exalted: 0.004 } })
    await appendSnapshot({ t: NOW, league, type: 'Currency', rates: { divine: 1, exalted: 0.005 } })
    vi.setSystemTime(NOW + 30 * 60 * 1000)
    try {
      query = { league, range: '1h' }
      const response = await handler({})
      expect(response.range).toBe('1h')
      expect(response.categories.find(category => category.type === 'Currency')?.startAt).toBe(NOW - HOUR_MS)
      expect(response.items.find(item => item.id === 'exalted')).toMatchObject({ value: 0.005, startValue: 0.004 })

      query = { league: LEAGUE, range: '1h' }
      const other = await handler({})
      expect(other.categories.find(category => category.type === 'Currency')?.startAt).toBeNull()
    } finally {
      vi.setSystemTime(NOW)
    }
  })

  it('marks items whose start or latest price is a brief outlier', async () => {
    const league = 'Backfill-League'
    for (const hours of [5, 4, 3, 2, 1, 0]) {
      await appendSnapshot({
        t: NOW - hours * HOUR_MS,
        league,
        type: 'Essences',
        rates: { divine: 1, late: hours ? 0.1 : 9, early: hours === 5 ? 9 : 0.1, calm: 0.1 + hours / 100 }
      })
    }
    query = { league, range: '24h' }
    const { items } = await handler({})
    expect(items.filter(item => item.unsettled).map(item => item.id).sort()).toEqual(['early', 'late'])
    expect(items.find(item => item.id === 'calm')).not.toHaveProperty('unsettled')
  })

  it('validates league and range', async () => {
    query = { range: '24h' }
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
    query = { league: LEAGUE, range: '1y' }
    await expect(handler({})).rejects.toMatchObject({ statusCode: 400 })
  })
})

describe('/api/items', () => {
  it('lists the items of all recorded categories with name, icon and base type', async () => {
    query = { league: LEAGUE }
    const { league, items } = await itemsHandler({})
    expect(league).toBe(LEAGUE)
    expect(items).toEqual(expect.arrayContaining([
      { type: 'Currency', id: 'divine', name: 'Divine Orb', image: 'https://x/divine.png' },
      { type: 'Runes', id: 'iron-rune', name: 'Iron Rune' },
      { type: 'UniqueWeapons', id: 'axe', name: 'Axe', baseType: 'Hatchet' },
      { type: 'TrackedItems', id: 'ring', name: 'Ring' }
    ]))
  })

  it('returns an empty list for unknown leagues and rejects a missing one', async () => {
    query = { league: 'Nope' }
    expect(await itemsHandler({})).toEqual({ league: 'Nope', items: [] })
    query = {}
    await expect(itemsHandler({})).rejects.toMatchObject({ statusCode: 400 })
  })
})
