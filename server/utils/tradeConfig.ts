import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { TrackedItemProfile } from '~~/shared/types/poe'
import {
  DEFAULT_TRADE_ITEM_INTERVAL_MINUTES,
  DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS,
  DEFAULT_TRADE_PRICE_METHOD,
  DEFAULT_TRADE_PRICE_SAMPLE_SIZE,
  MAX_TRADE_PRICE_SAMPLE_SIZE,
  TRADE_PRICE_METHODS,
  type TradePriceMethod
} from '~~/shared/types/constants'
import { classifyTrackedItems } from '~~/shared/utils/trackedItems'
import { serverLog } from '~~/server/utils/serverLog'
import { ensureDataConfigFile, resolveDataConfigPath } from '~~/server/utils/configFile'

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
  if (normalized) serverLog.warn(`[trade] invalid POE2_TRADE_PRICE_METHOD "${normalized}", using ${DEFAULT_TRADE_PRICE_METHOD}`)
  return DEFAULT_TRADE_PRICE_METHOD
}

export function resolveTradeMinListingAgeSeconds(): number {
  const env = process.env.NUXT_TRADE_MIN_LISTING_AGE_SECONDS?.trim()
  const raw: unknown = env || useRuntimeConfig().trade.minListingAgeSeconds
  const parsed = Number(raw)
  if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed)
  if (raw !== undefined && raw !== '') serverLog.warn(`[trade] invalid POE2_TRADE_MIN_LISTING_AGE_SECONDS "${String(raw)}", using ${DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS}`)
  return DEFAULT_TRADE_MIN_LISTING_AGE_SECONDS
}

export function resolveTrackedItemsConfigPath(): string {
  const runtime = useRuntimeConfig().trade.itemsConfig
  const configured = (typeof runtime === 'string' ? runtime.trim() : '')
    || process.env.NUXT_TRADE_ITEMS_CONFIG?.trim()
    || ''
  return resolveDataConfigPath(configured, DEFAULT_CONFIG_PATH_IN_DB_DIR)
}

export async function ensureTrackedItemsConfigFile(): Promise<{ path: string, created: boolean }> {
  return await ensureDataConfigFile({
    path: resolveTrackedItemsConfigPath(),
    templatePath: BUNDLED_CONFIG_PATH,
    label: 'Tracked items',
    logTag: 'trade'
  })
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
    const items: TrackedItemProfile[] = []
    for (const entry of classifyTrackedItems(list)) {
      if (entry.status === 'invalid') serverLog.warn(`[trade] skipped item profile #${entry.index}: missing id or baseType/name`)
      else if (entry.status === 'duplicate') serverLog.warn(`[trade] skipped duplicate item profile id "${entry.profile.id}"`)
      else if (entry.profile.enabled !== false) items.push(entry.profile)
    }
    return { path, items }
  } catch (err) {
    serverLog.warn(`[trade] failed to parse tracked items config at ${path}; treating as empty`, err)
    return { path, items: [] }
  }
}
