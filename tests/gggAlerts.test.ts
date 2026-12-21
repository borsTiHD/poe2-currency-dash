import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('ggg-alerts')
const configPath = join(db.dir, 'alerts.json')
const runtime = {
  snapshot: { leagues: 'Rise', types: 'Currency', intervalMinutes: 60, retentionDays: 125 },
  trade: { enabled: false },
  gggExchange: { enabled: true, pairs: 'reference', backfill: true, maxHoursPerRun: 24, requestTimeoutMs: 60000, availabilityDelayMinutes: 5 },
  alerts: { enabled: true, config: configPath, linkBaseUrl: 'https://dash.example/', maxRules: 100, notifyTimeoutMs: 2000 },
  public: { appVersion: '1.2.3' }
}
installNitroGlobals(runtime)

const { resetAlertsConfigCache } = await import('~~/server/utils/alertConfig')
const { evaluateGggAlerts, GGG_ALERT_MAX_AGE_MS } = await import('~~/server/utils/alertEvaluator')
const { flushAlertDeliveries } = await import('~~/server/utils/alertNotifier')
const { readAlertStates } = await import('~~/server/utils/alertState')
const { ensureGggItemIndexes, storeGggExchangeHour } = await import('~~/server/utils/gggExchangeStore')
const { rollupGggDays } = await import('~~/server/utils/gggExchangeDays')
const { resetGggItemLookupForTests } = await import('~~/server/utils/gggItemLookup')
const { resetGggVolumesCacheForTests } = await import('~~/server/utils/gggVolumes')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')
const { appendSnapshot } = await import('~~/server/utils/snapshotStore')
const { GGG_REFERENCE_ITEM_IDS } = await import('~~/shared/utils/gggItems')
const { TYPICAL_CURRENCY_META } = await import('~~/shared/utils/typicalCurrencies')

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const FIRST_DAY = Date.UTC(2026, 11, 10)
const LAST_HOUR = FIRST_DAY + 5 * DAY_MS + 12 * HOUR_MS
const WINDOW_START = LAST_HOUR - 23 * HOUR_MS
const NOW = LAST_HOUR + HOUR_MS + 30 * 60_000
const ANNUL = 'Metadata/Items/Currency/CurrencyRemoveMod'
const { divine: DIVINE, chaos: CHAOS } = GGG_REFERENCE_ITEM_IDS
const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }))

/** Pair row with constant ratios; `stockA` is the order book stock of the first item. */
function row(a: number, b: number, volA: number, volB: number, stockA = 0): number[] {
  return [a, b, volA, volB, 1, 1, 1, 1, stockA, 0, 0, 0]
}

async function seed() {
  const index = await ensureGggItemIndexes([ANNUL, DIVINE, CHAOS])
  const annul = index.get(ANNUL)!
  const divine = index.get(DIVINE)!
  const chaos = index.get(CHAOS)!
  for (let hour = FIRST_DAY; hour <= LAST_HOUR; hour += HOUR_MS) {
    const factor = hour >= WINDOW_START ? 3 : 1
    await storeGggExchangeHour('Rise', hour, [
      row(annul, divine, 10 * factor, 2 * factor, 50),
      row(annul, chaos, 4 * factor, 20 * factor, 30),
      row(divine, chaos, 1, 25)
    ])
  }
  await rollupGggDays('Rise')
  await upsertItemCatalog('Rise', 'Currency', [
    { id: 'annul', name: 'Orb of Annulment', image: 'https://example.test/annul.webp' }
  ])
  await appendSnapshot({ t: LAST_HOUR, league: 'Rise', type: 'Currency', rates: { annul: 2, exalted: 0.5 } })
}

function writeRules(rules: Array<Record<string, unknown>>) {
  writeFileSync(configPath, JSON.stringify({
    channels: {
      discord: { type: 'discord', url: 'https://discord.example/api/webhooks/1/secret' },
      hook: { type: 'generic', url: 'https://hooks.example/poe2' }
    },
    rules
  }))
  resetAlertsConfigCache()
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  resetGggVolumesCacheForTests()
  resetGggItemLookupForTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

afterAll(() => {
  db.cleanup()
})

describe('GGG exchange alerts', () => {
  it('checks volume, supply and swing against the stored exchange hours', async () => {
    await seed()
    writeRules([
      { id: 'volume', itemId: 'annul', condition: 'gggVolumeChange', value: 150, channels: ['hook'] },
      { id: 'stock', itemId: 'annul', condition: 'gggStockBelow', value: 100, channels: ['discord'] },
      { id: 'swing', itemId: 'annul', condition: 'gggSwingAbove', value: 5, channels: ['hook'] },
      { id: 'price', itemId: 'annul', condition: 'above', value: 1, channels: ['hook'] },
      { id: 'unmapped', itemId: 'nothing-like-this', condition: 'gggStockBelow', value: 100, channels: ['hook'] }
    ])

    const triggers = await evaluateGggAlerts({ league: 'Rise', latestHour: LAST_HOUR }, NOW)
    expect(triggers.map(trigger => trigger.rule.id).sort()).toEqual(['stock', 'volume'])
    const volume = triggers.find(trigger => trigger.rule.id === 'volume')!
    expect(volume.value).toBeCloseTo(200)
    expect(volume.ggg).toMatchObject({ hours: 24, units: 24 * 42, baselineUnits: 24 * 14, baselineDays: 4, stock: 80, swing: 0 })
    expect(volume.rate).toBe(4)
    expect(volume.triggeredAt).toBe(LAST_HOUR + HOUR_MS)
    expect(volume.item).toEqual({ id: 'annul', name: 'Orb of Annulment', image: 'https://example.test/annul.webp' })
    expect(volume.target?.name).toBe('Exalted Orb')
    expect(volume.url).toBe('https://dash.example/currency/annul?league=Rise&type=Currency&target=exalted')

    const states = new Map((await readAlertStates({ league: 'Rise' })).map(state => [state.ruleId, state]))
    expect(states.get('swing')).toMatchObject({ active: false, lastValue: 0 })
    expect(states.has('price')).toBe(false)
    expect(states.has('unmapped')).toBe(false)

    await flushAlertDeliveries()
    const bodies = fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse(String(init?.body)) }))
    const generic = bodies.find(call => call.url === 'https://hooks.example/poe2')!.body
    expect(generic).toMatchObject({
      ruleId: 'volume',
      condition: 'gggVolumeChange',
      itemName: 'Orb of Annulment',
      itemImage: 'https://example.test/annul.webp',
      url: 'https://dash.example/currency/annul?league=Rise&type=Currency&target=exalted',
      headline: 'Exchange volume up 200 %'
    })
    const embed = bodies.find(call => call.url.startsWith('https://discord.example'))!.body.embeds[0]
    expect(embed).toMatchObject({
      title: 'Orb of Annulment',
      description: '**Exchange supply below 100 units**',
      thumbnail: { url: 'https://example.test/annul.webp' },
      footer: { text: 'Rates in Exalted Orb · poe2-currency-dash', icon_url: TYPICAL_CURRENCY_META.exalted.image }
    })
    expect(embed.fields).toContainEqual({ name: 'Supply (median)', value: '80 units', inline: true })

    expect(await evaluateGggAlerts({ league: 'Rise', latestHour: LAST_HOUR }, NOW)).toEqual([])
  })

  it('skips stale hours and other leagues', async () => {
    writeRules([{ id: 'stock-other', league: 'Other', itemId: 'annul', condition: 'gggStockBelow', value: 100, channels: ['hook'] }])
    expect(await evaluateGggAlerts({ league: 'Rise', latestHour: LAST_HOUR }, NOW)).toEqual([])
    writeRules([{ id: 'stock-late', itemId: 'annul', condition: 'gggStockBelow', value: 100, channels: ['hook'] }])
    expect(await evaluateGggAlerts({ league: 'Rise', latestHour: LAST_HOUR }, LAST_HOUR + HOUR_MS + GGG_ALERT_MAX_AGE_MS + 1)).toEqual([])
    expect(await readAlertStates({ ruleIds: ['stock-other', 'stock-late'] })).toEqual([])
  })
})
