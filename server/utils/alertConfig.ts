import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { AdminAlertChannel, AlertChannelType, AlertRule } from '~~/shared/types/poe'
import { ALERT_CHANNEL_TYPES, readAlertRule, trimmed } from '~~/shared/utils/alertRules'
import { ensureDataConfigFile, resolveDataConfigPath } from '~~/server/utils/configFile'
import { parseBoolean } from '~~/server/utils/parseBoolean'
import { resolveAlertLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'
import { isRecord } from '~~/shared/utils/values'

const DEFAULT_CONFIG_FILE = 'alerts.json'
const BUNDLED_CONFIG_PATH = resolve(process.cwd(), 'config', DEFAULT_CONFIG_FILE)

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
    if (!ALERT_CHANNEL_TYPES.includes(type)) {
      serverLog.warn(`[alerts] skipped channel "${id}": type must be one of ${ALERT_CHANNEL_TYPES.join(', ')}`)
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

/** Channels of the file for the admin area: never with an address or token. */
export function listAlertChannels(raw: unknown): AdminAlertChannel[] {
  if (!isRecord(raw)) return []
  return Object.entries(raw).map(([id, entry]) => {
    const channel = isRecord(entry) ? entry : {}
    const type = ALERT_CHANNEL_TYPES.find(value => value === trimmed(channel.type)) ?? null
    const status = channel.enabled === false ? 'off' : type && isHttpUrl(trimmed(channel.url)) ? 'active' : 'invalid'
    return { id, type, status }
  })
}

export function parseAlertRule(raw: unknown, index: number, channels: Map<string, AlertChannel>): AlertRule | null {
  if (isRecord(raw) && raw.enabled === false) return null
  const { rule, problem } = readAlertRule(raw)
  const skip = (reason: string) => {
    const id = isRecord(raw) ? trimmed(raw.id) : ''
    serverLog.warn(`[alerts] skipped rule ${id ? `"${id}"` : `#${index}`}: ${reason}`)
    return null
  }
  if (!rule) return skip(problem)
  const known = rule.channels.filter(channelId => channels.has(channelId))
  for (const channelId of rule.channels) {
    if (!channels.has(channelId)) serverLog.warn(`[alerts] rule "${rule.id}" references unknown or disabled channel "${channelId}"`)
  }
  if (!known.length) return skip('no usable channel')
  const { enabled: _enabled, ...active } = rule
  return { ...active, channels: known }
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
