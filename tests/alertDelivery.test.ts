import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AlertCondition, AlertRule } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import type { AlertTrigger } from '~~/server/utils/alertNotifier'
import { installNitroGlobals } from './helpers/nitro'

const configPath = process.env.TEST_ALERTS_CONFIG?.trim()
const runDelivery = Boolean(configPath) && process.env.TEST_DATABASE !== 'postgres'
const LEAGUE = 'Test League'
const ANNUL = { id: 'annul', name: 'Orb of Annulment', image: 'https://assets.poe.ninja/poe2/items/stackablecurrency/annullorb.webp' }
const DIVINE = { id: 'divine', ...TYPICAL_CURRENCY_META.divine }
const EXALTED = { id: 'exalted', ...TYPICAL_CURRENCY_META.exalted }

installNitroGlobals({ alerts: { enabled: true, maxRules: 100, notifyTimeoutMs: 10000 }, public: { appVersion: 'test' } })

const { parseAlertsConfig } = await import('~~/server/utils/alertConfig')
const { sendAlertToChannel } = await import('~~/server/utils/alertNotifier')
const { alertDetailUrl } = await import('~~/server/utils/alertSubjects')

function rule(condition: AlertCondition, itemId: string, label: string, value: number, extra: Partial<AlertRule> = {}): AlertRule {
  return { id: `test-${condition}`, label: `[Test] ${label}`, type: 'Currency', itemId, targetId: 'exalted', condition, value, cooldownMinutes: 60, channels: [], ...extra }
}

/** One made-up trigger per message layout: rising (green), falling (red) and exchange warning (yellow). */
const SAMPLES: Record<string, Omit<AlertTrigger, 'triggeredAt' | 'league' | 'type'>> = {
  above: { rule: rule('above', 'divine', 'Divine Orb above 300 Exalted', 300), value: 312.5, rate: 312.5, item: DIVINE, target: EXALTED },
  changePercent: {
    rule: rule('changePercent', 'divine', 'Divine Orb dropped 10 % in 24 h', -10, { windowHours: 24 }),
    value: -12.4,
    rate: 262.8,
    baseline: 300,
    item: DIVINE,
    target: EXALTED
  },
  gggVolumeChange: {
    rule: rule('gggVolumeChange', 'annul', 'Orb of Annulment exchange volume', 100),
    value: 182.4,
    rate: 41.3,
    ggg: { hours: 24, units: 3810, stock: 1420, swing: 4.2, baselineUnits: 1350, baselineDays: 7 },
    item: ANNUL,
    target: EXALTED
  },
  gggStockBelow: {
    rule: rule('gggStockBelow', 'annul', 'Orb of Annulment supply low', 500),
    value: 380,
    rate: 41.3,
    ggg: { hours: 24, units: 2950, stock: 380, swing: 6.1 },
    item: ANNUL,
    target: EXALTED
  }
}

function list(value: string | undefined): string[] {
  return (value ?? '').split(',').map(entry => entry.trim()).filter(Boolean)
}

describe.skipIf(!runDelivery)('alert delivery to real channels (TEST_ALERTS_CONFIG)', () => {
  it('sends the sample messages to the configured channels', async () => {
    const path = resolve(configPath!)
    const config = parseAlertsConfig(JSON.parse(readFileSync(path, 'utf8')), path)
    const wanted = list(process.env.TEST_ALERTS_CHANNELS)
    const unknown = wanted.filter(id => !config.channels.has(id))
    expect(unknown, 'unknown or disabled channels in TEST_ALERTS_CHANNELS').toEqual([])
    const channels = wanted.length ? wanted.map(id => config.channels.get(id)!) : [...config.channels.values()]
    expect(channels.length, 'no enabled channel in the alerts config').toBeGreaterThan(0)

    const requested = list(process.env.TEST_ALERTS_SAMPLES)
    const samples = requested.includes('all') ? Object.keys(SAMPLES) : requested.length ? requested : ['gggVolumeChange']
    expect(samples.filter(name => !SAMPLES[name]), `TEST_ALERTS_SAMPLES must be "all" or one of ${Object.keys(SAMPLES).join(', ')}`).toEqual([])

    const linkBase = (process.env.TEST_ALERTS_LINK_BASE_URL ?? process.env.POE2_ALERTS_LINK_BASE_URL ?? '').trim().replace(/\/+$/, '')
    for (const channel of channels) {
      for (const name of samples) {
        const sample = SAMPLES[name]!
        await sendAlertToChannel(channel, {
          ...sample,
          league: LEAGUE,
          type: 'Currency',
          ...(linkBase ? { url: alertDetailUrl(linkBase, sample.rule, LEAGUE) } : {}),
          triggeredAt: Date.now()
        })
      }
    }
  }, 120_000)
})
