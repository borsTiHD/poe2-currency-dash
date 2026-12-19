import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readTrackedItemsTemplate, trackedItemsTemplateIds } from './helpers/trackedItemsTemplate'
import {
  ensureTrackedItemsConfigFile,
  loadTrackedItemsConfig,
  resolveTradeItemIntervalMinutes,
  resolveTradeMinListingAgeSeconds,
  resolveTradePriceMethod,
  resolveTradePriceSampleSize,
  resolveTradeUserAgent
} from '~~/server/utils/tradeConfig'

const tempDirs: string[] = []
const ENV_KEYS = [
  'NUXT_DATABASE_PATH',
  'NUXT_TRADE_ITEMS_CONFIG',
  'NUXT_TRADE_BASES_CONFIG',
  'NUXT_TRADE_ITEM_INTERVAL_MINUTES',
  'NUXT_TRADE_BASE_INTERVAL_MINUTES',
  'NUXT_TRADE_USER_AGENT',
  'NUXT_TRADE_PRICE_SAMPLE_SIZE',
  'NUXT_TRADE_PRICE_METHOD',
  'NUXT_TRADE_MIN_LISTING_AGE_SECONDS'
] as const
const originalEnv = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]))

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-trade-config-'))
  tempDirs.push(dir)
  return dir
}

function installRuntime(trade: Record<string, unknown> = {}) {
  const runtime = {
    exchangeProvider: 'poe.ninja',
    trade: {
      enabled: true,
      searchEnabled: true,
      itemIntervalMinutes: 120,
      itemsConfig: '',
      userAgent: 'poe2-test-agent/1.0',
      ...trade
    }
  }
  ;(globalThis as unknown as { useRuntimeConfig: () => unknown }).useRuntimeConfig = () => runtime
}

beforeEach(() => {
  for (const key of ENV_KEYS) Reflect.deleteProperty(process.env, key)
  installRuntime()
})

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key]
    if (value === undefined) Reflect.deleteProperty(process.env, key)
    else process.env[key] = value
  }
})

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
})

describe('tracked items config', () => {
  it('creates the default config next to the DB from the bundled template', async () => {
    const dir = makeTempDir()
    process.env.NUXT_DATABASE_PATH = join(dir, 'snapshots.sqlite')
    const first = await ensureTrackedItemsConfigFile()
    expect(first.created).toBe(true)
    expect(first.path).toBe(join(dir, 'tracked-items.json'))
    const parsed = JSON.parse(readFileSync(first.path, 'utf8')) as { items: Array<Record<string, unknown>> }
    const template = readTrackedItemsTemplate()
    expect(parsed.items.map(item => item.id)).toEqual(template.map(item => item.id))
    expect(parsed.items[0]?.baseType).toBe(template[0]?.baseType)

    const second = await ensureTrackedItemsConfigFile()
    expect(second.created).toBe(false)
  })

  it('ignores legacy tracked-bases.json and legacy config env aliases', async () => {
    const dir = makeTempDir()
    process.env.NUXT_DATABASE_PATH = join(dir, 'snapshots.sqlite')
    process.env.NUXT_TRADE_BASES_CONFIG = join(dir, 'tracked-bases.json')
    process.env.NUXT_TRADE_BASE_INTERVAL_MINUTES = '90'
    writeFileSync(join(dir, 'tracked-bases.json'), JSON.stringify({
      bases: [{ id: 'legacy-ring', baseType: 'Sapphire Ring' }]
    }))
    const ensured = await ensureTrackedItemsConfigFile()
    expect(ensured.created).toBe(true)
    expect(ensured.path).toBe(join(dir, 'tracked-items.json'))
    const persisted = JSON.parse(readFileSync(join(dir, 'tracked-items.json'), 'utf8')) as { items: Array<{ id: string }> }
    expect(persisted.items.map(item => item.id)).toEqual(trackedItemsTemplateIds())
    expect(persisted.items.some(item => item.id === 'legacy-ring')).toBe(false)
    const loaded = await loadTrackedItemsConfig()
    expect(loaded.items.map(item => item.id)).toEqual(trackedItemsTemplateIds())
    expect(resolveTradeItemIntervalMinutes()).toBe(120)
  })

  it('ignores the old bases config shape', async () => {
    const dir = makeTempDir()
    const oldShapePath = join(dir, 'old-shape.json')
    writeFileSync(oldShapePath, JSON.stringify({
      bases: [{ id: 'legacy-ring', baseType: 'Sapphire Ring' }]
    }))
    process.env.NUXT_TRADE_ITEMS_CONFIG = oldShapePath
    const loaded = await loadTrackedItemsConfig()
    expect(loaded.items).toEqual([])
  })

  it('parses custom profiles, defaults rarities and skips invalid/duplicate/disabled entries', async () => {
    const dir = makeTempDir()
    const customPath = join(dir, 'custom-items.json')
    writeFileSync(customPath, JSON.stringify({
      items: [
        { id: 'unique-item', name: 'Headhunter' },
        {
          id: 'base-item',
          baseType: 'Heavy Belt',
          minItemLevel: 82,
          minQuality: 20,
          corrupted: false,
          instantBuyout: false,
          onlineOnly: false
        },
        { id: 'unique-item', name: 'Duplicate' },
        { id: 'invalid-item' },
        { id: 'disabled-item', baseType: 'Heavy Belt', enabled: false }
      ]
    }))
    process.env.NUXT_TRADE_ITEMS_CONFIG = customPath
    const loaded = await loadTrackedItemsConfig()
    expect(loaded.path).toBe(customPath)
    expect(loaded.items.map(i => i.id)).toEqual(['unique-item', 'base-item'])
    expect(loaded.items[0]).toMatchObject({ name: 'Headhunter', rarity: 'unique' })
    expect(loaded.items[1]).toMatchObject({
      baseType: 'Heavy Belt',
      rarity: 'normal',
      minItemLevel: 82,
      minQuality: 20,
      corrupted: false,
      instantBuyout: false,
      onlineOnly: false
    })
    expect(loaded.items[0]).toMatchObject({ instantBuyout: true, onlineOnly: true })
  })

  it('treats malformed JSON as an empty list', async () => {
    const dir = makeTempDir()
    const broken = join(dir, 'broken.json')
    writeFileSync(broken, '{ not-json')
    process.env.NUXT_TRADE_ITEMS_CONFIG = broken
    const loaded = await loadTrackedItemsConfig()
    expect(loaded.items).toEqual([])
  })

  it('resolves interval defaults and env overrides', () => {
    expect(resolveTradeItemIntervalMinutes()).toBe(120)
    process.env.NUXT_TRADE_ITEM_INTERVAL_MINUTES = '45'
    expect(resolveTradeItemIntervalMinutes()).toBe(45)
    process.env.NUXT_TRADE_ITEM_INTERVAL_MINUTES = 'invalid'
    expect(resolveTradeItemIntervalMinutes()).toBe(120)
  })

  it('resolves the price sample size with bounds', () => {
    expect(resolveTradePriceSampleSize()).toBe(20)
    process.env.NUXT_TRADE_PRICE_SAMPLE_SIZE = '10'
    expect(resolveTradePriceSampleSize()).toBe(10)
    process.env.NUXT_TRADE_PRICE_SAMPLE_SIZE = '500'
    expect(resolveTradePriceSampleSize()).toBe(50)
    process.env.NUXT_TRADE_PRICE_SAMPLE_SIZE = '0'
    expect(resolveTradePriceSampleSize()).toBe(20)
  })

  it('resolves the minimum listing age, 0 disables it', () => {
    expect(resolveTradeMinListingAgeSeconds()).toBe(30)
    process.env.NUXT_TRADE_MIN_LISTING_AGE_SECONDS = '90'
    expect(resolveTradeMinListingAgeSeconds()).toBe(90)
    process.env.NUXT_TRADE_MIN_LISTING_AGE_SECONDS = '0'
    expect(resolveTradeMinListingAgeSeconds()).toBe(0)
    process.env.NUXT_TRADE_MIN_LISTING_AGE_SECONDS = '-5'
    expect(resolveTradeMinListingAgeSeconds()).toBe(30)
  })

  it('resolves the price method and falls back on invalid values', () => {
    expect(resolveTradePriceMethod()).toBe('trimmed')
    process.env.NUXT_TRADE_PRICE_METHOD = 'MEDIAN'
    expect(resolveTradePriceMethod()).toBe('median')
    process.env.NUXT_TRADE_PRICE_METHOD = 'min'
    expect(resolveTradePriceMethod()).toBe('min')
    process.env.NUXT_TRADE_PRICE_METHOD = 'average'
    expect(resolveTradePriceMethod()).toBe('trimmed')
  })

  it('resolves the user agent from runtime config', () => {
    expect(resolveTradeUserAgent()).toBe('poe2-test-agent/1.0')
  })
})
