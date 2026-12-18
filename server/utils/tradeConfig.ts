import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { TrackedItemProfile, TradeItemRarity } from '~~/shared/types/poe'
import {
  DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
  DEFAULT_TRADE_PRICE_METHOD,
  DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
  MAX_TRADE_PRICE_SAMPLE_SIZE,
  TRADE_PRICE_METHODS,
  type TradePriceMethod
} from '~~/shared/types/constants'
import { serverLog } from '~~/server/utils/serverLog'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'

const DEFAULT_CONFIG_PATH_IN_DB_DIR = 'tracked-items.json'
const BUNDLED_CONFIG_PATH = resolve(process.cwd(), 'config', 'tracked-items.json')

export function parseBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (['false', '0', 'no', 'off'].includes(normalized)) return false
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true
  }
  if (value === 0) return false
  if (value === 1) return true
  return fallback
}

export function resolveTradeEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().trade.enabled
  return parseBoolean(raw, true)
}

export function resolveTradeSearchEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().trade.searchEnabled
  return parseBoolean(raw, true)
}

export function resolveTradeItemIntervalMinutes(): number {
  const env = process.env.NUXT_TRADE_ITEM_INTERVAL_MINUTES?.trim()
  const raw: unknown = env || useRuntimeConfig().trade.itemIntervalMinutes
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 5) return Math.floor(parsed)
  return DEFAULT_TRADE_ITEM_INTERVAL_MINUTES
}

export function resolveTradePriceSampleSize(): number {
  const env = process.env.NUXT_TRADE_PRICE_SAMPLE_SIZE?.trim()
  const raw: unknown = env || useRuntimeConfig().trade.priceSampleSize
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 1) return Math.min(MAX_TRADE_PRICE_SAMPLE_SIZE, Math.floor(parsed))
  return DEFAULT_TRADE_PRICE_SAMPLE_SIZE
}

export function resolveTradePriceMethod(): TradePriceMethod {
  const env = process.env.NUXT_TRADE_PRICE_METHOD?.trim()
  const raw: unknown = env || useRuntimeConfig().trade.priceMethod
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if ((TRADE_PRICE_METHODS as readonly string[]).includes(normalized)) return normalized as TradePriceMethod
  if (normalized) serverLog.warn(`[trade] invalid NUXT_TRADE_PRICE_METHOD "${normalized}", using ${DEFAULT_TRADE_PRICE_METHOD}`)
  return DEFAULT_TRADE_PRICE_METHOD
}

export function resolveTradeUserAgent(): string {
  const raw: unknown = useRuntimeConfig().trade.userAgent
  if (typeof raw === 'string' && raw.trim()) return raw.trim()
  const env = process.env.NUXT_TRADE_USER_AGENT?.trim()
  if (env) return env
  return resolveAppUserAgent()
}

export function resolveTrackedItemsConfigPath(): string {
  const runtime = useRuntimeConfig().trade.itemsConfig
  const configured = (typeof runtime === 'string' ? runtime.trim() : '')
    || process.env.NUXT_TRADE_ITEMS_CONFIG?.trim()
    || ''
  if (configured) return resolve(process.cwd(), configured)
  const dbConfigured = process.env.NUXT_DATABASE_PATH?.trim()
  if (dbConfigured) {
    return join(dirname(resolve(process.cwd(), dbConfigured)), DEFAULT_CONFIG_PATH_IN_DB_DIR)
  }
  const dataDir = process.env.NUXT_DATA_DIR || process.env.NITRO_DATA_DIR || '.data'
  return resolve(process.cwd(), dataDir, DEFAULT_CONFIG_PATH_IN_DB_DIR)
}

function isValidJson(content: string): boolean {
  try {
    JSON.parse(content)
    return true
  } catch {
    return false
  }
}

async function resolveInitialConfigContent(): Promise<{ content: string, source: string }> {
  let bundled: string
  try {
    bundled = await readFile(BUNDLED_CONFIG_PATH, 'utf8')
  } catch (err) {
    throw new Error(`Tracked items template not found at ${BUNDLED_CONFIG_PATH}`, { cause: err })
  }
  if (!isValidJson(bundled)) {
    throw new Error(`Tracked items template at ${BUNDLED_CONFIG_PATH} is not valid JSON`)
  }
  return { content: ensureTrailingNewline(bundled), source: `bundled template ${BUNDLED_CONFIG_PATH}` }
}

function ensureTrailingNewline(content: string): string {
  return content.endsWith('\n') ? content : `${content}\n`
}

export async function ensureTrackedItemsConfigFile(): Promise<{ path: string, created: boolean }> {
  const path = resolveTrackedItemsConfigPath()
  await mkdir(dirname(path), { recursive: true })
  try {
    await readFile(path, 'utf8')
    return { path, created: false }
  } catch {
    const { content, source } = await resolveInitialConfigContent()
    try {
      await writeFile(path, content, { encoding: 'utf8', flag: 'wx' })
      serverLog.info(`[trade] created tracked items config at ${path} from ${source}`)
      return { path, created: true }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') return { path, created: false }
      throw err
    }
  }
}

function parseProfile(raw: unknown, index: number): TrackedItemProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    serverLog.warn(`[trade] skipped invalid item profile #${index}`)
    return null
  }
  const item = raw as Record<string, unknown>
  const id = typeof item.id === 'string' ? item.id.trim() : ''
  const baseType = typeof item.baseType === 'string' && item.baseType.trim() ? item.baseType.trim() : undefined
  const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : undefined
  if (!id || (!baseType && !name)) {
    serverLog.warn(`[trade] skipped item profile #${index}: missing id or baseType/name`)
    return null
  }
  const defaultRarity: TradeItemRarity = name ? 'unique' : 'normal'
  const rarity = typeof item.rarity === 'string' && ['normal', 'magic', 'rare', 'unique', 'any'].includes(item.rarity)
    ? item.rarity as TradeItemRarity
    : defaultRarity
  const numberOrUndefined = (value: unknown) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
    return Math.max(0, Math.floor(value))
  }
  const profile: TrackedItemProfile = {
    id,
    label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined,
    baseType,
    name,
    rarity,
    minItemLevel: numberOrUndefined(item.minItemLevel),
    maxItemLevel: numberOrUndefined(item.maxItemLevel),
    minQuality: numberOrUndefined(item.minQuality),
    corrupted: typeof item.corrupted === 'boolean' ? item.corrupted : undefined,
    onlineOnly: typeof item.onlineOnly === 'boolean' ? item.onlineOnly : true,
    enabled: typeof item.enabled === 'boolean' ? item.enabled : true
  }
  return profile
}

export async function loadTrackedItemsConfig(): Promise<{ path: string, items: TrackedItemProfile[] }> {
  const { path } = await ensureTrackedItemsConfigFile()
  try {
    const raw = await readFile(path, 'utf8')
    const parsed = JSON.parse(raw) as unknown
    const record = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as { items?: unknown }
      : undefined
    const list = Array.isArray(record?.items) ? record.items : []
    const seen = new Set<string>()
    const items: TrackedItemProfile[] = []
    list.forEach((entry, index) => {
      const profile = parseProfile(entry, index)
      if (!profile) return
      if (seen.has(profile.id)) {
        serverLog.warn(`[trade] skipped duplicate item profile id "${profile.id}"`)
        return
      }
      seen.add(profile.id)
      if (profile.enabled !== false) items.push(profile)
    })
    return { path, items }
  } catch (err) {
    serverLog.warn(`[trade] failed to parse tracked items config at ${path}; treating as empty`, err)
    return { path, items: [] }
  }
}
