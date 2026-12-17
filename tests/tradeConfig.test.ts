import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ensureTrackedItemsConfigFile,
  loadTrackedItemsConfig,
  resolveTradeItemIntervalMinutes,
  resolveTradeUserAgent
} from '~~/server/utils/tradeConfig'

const tempDirs: string[] = []
const ENV_KEYS = [
  'NUXT_DATABASE_PATH',
  'NUXT_TRADE_ITEMS_CONFIG',
  'NUXT_TRADE_BASES_CONFIG',
  'NUXT_TRADE_ITEM_INTERVAL_MINUTES',
  'NUXT_TRADE_BASE_INTERVAL_MINUTES',
  'NUXT_TRADE_USER_AGENT'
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
    expect(parsed.items[0]?.id).toBe('heavy-belt-normal-ilvl82')
    expect(parsed.items[0]?.baseType).toBe('Heavy Belt')

    const second = await ensureTrackedItemsConfigFile()
    expect(second.created).toBe(false)
  })

  it('migrates a legacy tracked-bases.json file into tracked-items.json', async () => {
    const dir = makeTempDir()
    process.env.NUXT_DATABASE_PATH = join(dir, 'snapshots.sqlite')
    writeFileSync(join(dir, 'tracked-bases.json'), JSON.stringify({
      bases: [{ id: 'legacy-ring', baseType: 'Sapphire Ring' }]
    }))
    const ensured = await ensureTrackedItemsConfigFile()
    expect(ensured.created).toBe(true)
    const persisted = JSON.parse(readFileSync(join(dir, 'tracked-items.json'), 'utf8')) as { bases: Array<{ id: string }> }
    expect(persisted.bases[0]?.id).toBe('legacy-ring')
    const loaded = await loadTrackedItemsConfig()
    expect(loaded.items).toHaveLength(1)
    expect(loaded.items[0]).toMatchObject({
      id: 'legacy-ring',
      baseType: 'Sapphire Ring',
      rarity: 'normal',
      onlineOnly: true,
      enabled: true
    })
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
      onlineOnly: false
    })
  })

  it('treats malformed JSON as an empty list', async () => {
    const dir = makeTempDir()
    const broken = join(dir, 'broken.json')
    writeFileSync(broken, '{ not-json')
    process.env.NUXT_TRADE_ITEMS_CONFIG = broken
    const loaded = await loadTrackedItemsConfig()
    expect(loaded.items).toEqual([])
  })

  it('resolves interval defaults and env overrides including legacy env', () => {
    expect(resolveTradeItemIntervalMinutes()).toBe(120)
    process.env.NUXT_TRADE_ITEM_INTERVAL_MINUTES = '45'
    expect(resolveTradeItemIntervalMinutes()).toBe(45)
    delete process.env.NUXT_TRADE_ITEM_INTERVAL_MINUTES
    process.env.NUXT_TRADE_BASE_INTERVAL_MINUTES = '90'
    expect(resolveTradeItemIntervalMinutes()).toBe(90)
    process.env.NUXT_TRADE_BASE_INTERVAL_MINUTES = 'invalid'
    expect(resolveTradeItemIntervalMinutes()).toBe(120)
  })

  it('resolves the user agent from runtime config', () => {
    expect(resolveTradeUserAgent()).toBe('poe2-test-agent/1.0')
  })
})
