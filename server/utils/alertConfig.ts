import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { AlertChannelType, AlertCondition, AlertRule, ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_TARGET_ID, EXCHANGE_TYPES, TRACKED_ITEMS_TYPE, isUniqueItemType } from '~~/shared/types/constants'
import { ALERT_CONDITIONS, isChangeAlertCondition, isGggAlertCondition } from '~~/shared/utils/alertConditions'
import { ensureDataConfigFile, resolveDataConfigPath } from '~~/server/utils/configFile'
import { parseBoolean } from '~~/server/utils/tradeConfig'
import { resolveAlertLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'

const DEFAULT_CONFIG_FILE = 'alerts.json'
const BUNDLED_CONFIG_PATH = resolve(process.cwd(), 'config', DEFAULT_CONFIG_FILE)
const CHANNEL_TYPES: AlertChannelType[] = ['discord', 'ntfy', 'generic']
export const DEFAULT_ALERT_COOLDOWN_MINUTES = 60
export const DEFAULT_ALERT_WINDOW_HOURS = 24
const MAX_WINDOW_HOURS = 24 * 365

export interface AlertChannel {
  id: string
  type: AlertChannelType
  url: string
  token?: string
}

export interface AlertsConfig {
  path: string
  channels: Map<string, AlertChannel>
  rules: AlertRule[]
}

/** Base URL of the dashboard for links in notifications (`POE2_ALERTS_LINK_BASE_URL`), null when unset or invalid. */
export function resolveAlertLinkBaseUrl(): string | null {
  const alerts = (useRuntimeConfig() as { alerts?: { linkBaseUrl?: unknown } }).alerts
  const raw = typeof alerts?.linkBaseUrl === 'string' ? alerts.linkBaseUrl.trim() : ''
  if (!raw) return null
  if (!isHttpUrl(raw)) {
    warnOnce('linkBaseUrl', '[alerts] ignored POE2_ALERTS_LINK_BASE_URL: must be an http(s) URL')
    return null
  }
  return raw.replace(/\/+$/, '')
}

const warned = new Set<string>()

function warnOnce(key: string, message: string) {
  if (warned.has(key)) return
  warned.add(key)
  serverLog.warn(message)
}

export function resolveAlertsEnabled(): boolean {
  const alerts = (useRuntimeConfig() as { alerts?: { enabled?: unknown } }).alerts
  return parseBoolean(alerts?.enabled, true)
}

export function resolveAlertsConfigPath(): string {
  const alerts = (useRuntimeConfig() as { alerts?: { config?: unknown } }).alerts
  const configured = (typeof alerts?.config === 'string' ? alerts.config.trim() : '')
    || process.env.NUXT_ALERTS_CONFIG?.trim()
    || ''
  return resolveDataConfigPath(configured, DEFAULT_CONFIG_FILE)
}

export async function ensureAlertsConfigFile(): Promise<{ path: string, created: boolean }> {
  return await ensureDataConfigFile({
    path: resolveAlertsConfigPath(),
    templatePath: BUNDLED_CONFIG_PATH,
    label: 'Alerts',
    logTag: 'alerts'
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function parseAlertChannels(raw: unknown): Map<string, AlertChannel> {
  const channels = new Map<string, AlertChannel>()
  if (!isRecord(raw)) return channels
  for (const [id, entry] of Object.entries(raw)) {
    if (!isRecord(entry)) {
      serverLog.warn(`[alerts] skipped invalid channel "${id}"`)
      continue
    }
    if (entry.enabled === false) continue
    const type = trimmed(entry.type) as AlertChannelType
    const url = trimmed(entry.url)
    if (!CHANNEL_TYPES.includes(type)) {
      serverLog.warn(`[alerts] skipped channel "${id}": type must be one of ${CHANNEL_TYPES.join(', ')}`)
      continue
    }
    if (!isHttpUrl(url)) {
      serverLog.warn(`[alerts] skipped channel "${id}": url must be an http(s) URL`)
      continue
    }
    const token = trimmed(entry.token)
    channels.set(id, { id, type, url, ...(token ? { token } : {}) })
  }
  return channels
}

export function parseAlertRule(raw: unknown, index: number, channels: Map<string, AlertChannel>): AlertRule | null {
  if (!isRecord(raw)) {
    serverLog.warn(`[alerts] skipped invalid rule #${index}`)
    return null
  }
  if (raw.enabled === false) return null
  const id = trimmed(raw.id)
  const skip = (reason: string) => {
    serverLog.warn(`[alerts] skipped rule ${id ? `"${id}"` : `#${index}`}: ${reason}`)
    return null
  }
  if (!id) return skip('missing id')
  const typeRaw = trimmed(raw.type) || 'Currency'
  if (!(EXCHANGE_TYPES as string[]).includes(typeRaw)) return skip(`unknown type "${typeRaw}"`)
  const itemId = trimmed(raw.itemId)
  if (!itemId) return skip('missing itemId')
  const targetId = trimmed(raw.targetId) || DEFAULT_TARGET_ID
  if (targetId === itemId) return skip('itemId and targetId must differ')
  const condition = trimmed(raw.condition) as AlertCondition
  if (!ALERT_CONDITIONS.includes(condition)) return skip(`condition must be one of ${ALERT_CONDITIONS.join(', ')}`)
  if (isGggAlertCondition(condition) && (typeRaw === TRACKED_ITEMS_TYPE || isUniqueItemType(typeRaw))) {
    return skip(`${condition} needs a category traded on the GGG Currency Exchange, not "${typeRaw}"`)
  }
  const value = typeof raw.value === 'number' ? raw.value : Number.NaN
  if (!Number.isFinite(value)) return skip('value must be a number')
  if (!isChangeAlertCondition(condition) && value <= 0) return skip(`value must be positive for ${condition}`)
  if (isChangeAlertCondition(condition) && (value === 0 || value <= -100)) return skip(`${condition} value must be non-zero and above -100`)

  let windowHours: number | undefined
  if (condition === 'changePercent') {
    const rawWindow = raw.windowHours === undefined ? DEFAULT_ALERT_WINDOW_HOURS : Number(raw.windowHours)
    if (!Number.isFinite(rawWindow) || rawWindow <= 0) return skip('windowHours must be a positive number')
    windowHours = Math.min(MAX_WINDOW_HOURS, rawWindow)
  }
  const cooldownRaw = raw.cooldownMinutes === undefined ? DEFAULT_ALERT_COOLDOWN_MINUTES : Number(raw.cooldownMinutes)
  const cooldownMinutes = Number.isFinite(cooldownRaw) && cooldownRaw >= 0 ? cooldownRaw : DEFAULT_ALERT_COOLDOWN_MINUTES

  const requested = Array.isArray(raw.channels) ? raw.channels.map(trimmed).filter(Boolean) : []
  const known = requested.filter(channelId => channels.has(channelId))
  for (const channelId of requested) {
    if (!channels.has(channelId)) serverLog.warn(`[alerts] rule "${id}" references unknown or disabled channel "${channelId}"`)
  }
  if (!known.length) return skip('no usable channel')

  const label = trimmed(raw.label)
  const league = trimmed(raw.league)
  return {
    id,
    ...(label ? { label } : {}),
    ...(league ? { league } : {}),
    type: typeRaw as ExchangeType,
    itemId,
    targetId,
    condition,
    value,
    ...(windowHours !== undefined ? { windowHours } : {}),
    cooldownMinutes,
    channels: Array.from(new Set(known))
  }
}

export function parseAlertsConfig(raw: unknown, path: string): AlertsConfig {
  const record = isRecord(raw) ? raw : {}
  const channels = parseAlertChannels(record.channels)
  const list = Array.isArray(record.rules) ? record.rules : []
  const { maxRules } = resolveAlertLimits()
  const seen = new Set<string>()
  const rules: AlertRule[] = []
  list.forEach((entry, index) => {
    const rule = parseAlertRule(entry, index, channels)
    if (!rule) return
    if (seen.has(rule.id)) {
      serverLog.warn(`[alerts] skipped duplicate rule id "${rule.id}"`)
      return
    }
    if (rules.length >= maxRules) {
      serverLog.warn(`[alerts] skipped rule "${rule.id}": more than ${maxRules} rules (POE2_ALERTS_MAX_RULES)`)
      return
    }
    seen.add(rule.id)
    rules.push(rule)
  })
  return { path, channels, rules }
}

let cached: { path: string, version: string, config: AlertsConfig } | null = null

/** Loads alerts.json; re-parsed only when the file changes, so validation warnings are logged once per edit. */
export async function loadAlertsConfig(): Promise<AlertsConfig> {
  const { path } = await ensureAlertsConfigFile()
  const version = await stat(path).then(info => `${info.mtimeMs}:${info.size}`, () => '')
  if (cached && cached.path === path && version && cached.version === version) return cached.config
  let config: AlertsConfig
  try {
    config = parseAlertsConfig(JSON.parse(await readFile(path, 'utf8')) as unknown, path)
  } catch (err) {
    serverLog.warn(`[alerts] failed to parse alerts config at ${path}; treating as empty`, err)
    config = { path, channels: new Map(), rules: [] }
  }
  cached = { path, version, config }
  return config
}

export function resetAlertsConfigCache() {
  cached = null
}
