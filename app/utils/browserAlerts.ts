import type { ExchangeApiResponse, ExchangeType } from '~~/shared/types/poe'
import { EXCHANGE_TYPES } from '~~/shared/types/constants'
import { resolveLines, resolveTypicalCurrencyLines, toTarget } from '~/utils/rates'

export const MAX_BROWSER_ALERTS = 20
/** Distinct league + category pairs; each one is an `/api/exchange` query in every open tab. */
export const MAX_BROWSER_ALERT_SOURCES = 6
const MAX_TEXT_LENGTH = 200

export const BROWSER_ALERT_CONDITIONS = ['above', 'below'] as const
export type BrowserAlertCondition = typeof BROWSER_ALERT_CONDITIONS[number]

/** Rate is always "target units per 1 item" (not inverted). `active` = condition currently holds (hysteresis). */
export interface BrowserAlertRule {
  id: string
  league: string
  type: ExchangeType
  itemId: string
  targetId: string
  condition: BrowserAlertCondition
  value: number
  name?: string
  image?: string
  targetName?: string
  createdAt: number
  active: boolean
  lastTriggeredAt?: number
}

export type BrowserAlertInput = Omit<BrowserAlertRule, 'id' | 'createdAt' | 'active' | 'lastTriggeredAt'>
export type BrowserAlertAddResult = 'added' | 'invalid' | 'limitAlerts' | 'limitSources'

export interface BrowserAlertSource {
  league: string
  type: ExchangeType
}

export interface BrowserAlertTrigger {
  rule: BrowserAlertRule
  rate: number
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value && value.length <= MAX_TEXT_LENGTH ? value : undefined
}

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

function isCondition(value: unknown): value is BrowserAlertCondition {
  return typeof value === 'string' && (BROWSER_ALERT_CONDITIONS as readonly string[]).includes(value)
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function browserAlertSourceKey(source: BrowserAlertSource): string {
  return `${source.league}\u0000${source.type}`
}

export function browserAlertSources(rules: BrowserAlertRule[]): BrowserAlertSource[] {
  const seen = new Set<string>()
  const out: BrowserAlertSource[] = []
  for (const rule of rules) {
    const source = { league: rule.league, type: rule.type }
    const key = browserAlertSourceKey(source)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(source)
  }
  return out
}

function parseRule(item: unknown): BrowserAlertRule | null {
  if (!item || typeof item !== 'object') return null
  const raw = item as Record<string, unknown>
  const id = text(raw.id)
  const league = text(raw.league)
  const itemId = text(raw.itemId)
  const targetId = text(raw.targetId)
  if (!id || !league || !itemId || !targetId || !isExchangeType(raw.type) || !isCondition(raw.condition) || !isPositive(raw.value)) return null
  const rule: BrowserAlertRule = {
    id,
    league,
    type: raw.type,
    itemId,
    targetId,
    condition: raw.condition,
    value: raw.value,
    createdAt: isPositive(raw.createdAt) ? raw.createdAt : 0,
    active: raw.active === true
  }
  const name = text(raw.name)
  const image = text(raw.image)
  const targetName = text(raw.targetName)
  if (name) rule.name = name
  if (image) rule.image = image
  if (targetName) rule.targetName = targetName
  if (isPositive(raw.lastTriggeredAt)) rule.lastTriggeredAt = raw.lastTriggeredAt
  return rule
}

/** Validates stored rules; drops invalid/duplicate ids and everything beyond the limits. */
export function parseBrowserAlerts(raw: string | null): BrowserAlertRule[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    const list = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>).rules
      : undefined
    if (!Array.isArray(list)) return []
    const out: BrowserAlertRule[] = []
    const ids = new Set<string>()
    const sources = new Set<string>()
    for (const item of list) {
      const rule = parseRule(item)
      if (!rule || ids.has(rule.id)) continue
      const key = browserAlertSourceKey(rule)
      if (!sources.has(key) && sources.size >= MAX_BROWSER_ALERT_SOURCES) continue
      ids.add(rule.id)
      sources.add(key)
      out.push(rule)
      if (out.length >= MAX_BROWSER_ALERTS) break
    }
    return out
  } catch {
    return []
  }
}

export function serializeBrowserAlerts(rules: BrowserAlertRule[]): string {
  return JSON.stringify({ rules })
}

export function conditionHolds(condition: BrowserAlertCondition, threshold: number, rate: number): boolean {
  return condition === 'above' ? rate >= threshold : rate <= threshold
}

/**
 * Adds a rule. `currentRate` arms the hysteresis: a rule whose condition already holds starts
 * active and only fires after the rate left and re-entered the range.
 */
export function addBrowserAlert(
  rules: BrowserAlertRule[],
  input: BrowserAlertInput,
  options: { id: string, now: number, currentRate: number | null }
): { rules: BrowserAlertRule[], result: BrowserAlertAddResult } {
  const candidate = parseRule({ ...input, id: options.id, createdAt: options.now, active: false })
  if (!candidate) return { rules, result: 'invalid' }
  if (rules.length >= MAX_BROWSER_ALERTS) return { rules, result: 'limitAlerts' }
  const sources = new Set(rules.map(browserAlertSourceKey))
  if (!sources.has(browserAlertSourceKey(candidate)) && sources.size >= MAX_BROWSER_ALERT_SOURCES) {
    return { rules, result: 'limitSources' }
  }
  candidate.active = options.currentRate !== null && conditionHolds(candidate.condition, candidate.value, options.currentRate)
  return { rules: [...rules, candidate], result: 'added' }
}

/** Current "target per 1 item" rate of a rule from its category's exchange response. */
export function rateForBrowserAlert(rule: BrowserAlertRule, exchange: ExchangeApiResponse | undefined): number | null {
  if (!exchange || exchange.league !== rule.league || exchange.type !== rule.type) return null
  const lines = resolveLines(exchange)
  const line = lines.find(item => item.id === rule.itemId)
  const target = lines.find(item => item.id === rule.targetId)
    ?? resolveTypicalCurrencyLines(exchange).find(item => item.id === rule.targetId)
  if (!line || !target) return null
  return toTarget(line.primaryValue, target.primaryValue)
}

/** Fires rules whose condition starts to hold and re-arms rules whose condition stopped holding. */
export function evaluateBrowserAlerts(
  rules: BrowserAlertRule[],
  exchanges: Map<string, ExchangeApiResponse>,
  now: number
): { rules: BrowserAlertRule[], triggered: BrowserAlertTrigger[], changed: boolean } {
  const triggered: BrowserAlertTrigger[] = []
  let changed = false
  const next = rules.map((rule) => {
    const rate = rateForBrowserAlert(rule, exchanges.get(browserAlertSourceKey(rule)))
    if (rate === null) return rule
    const holds = conditionHolds(rule.condition, rule.value, rate)
    if (holds === rule.active) return rule
    changed = true
    if (!holds) return { ...rule, active: false }
    const fired = { ...rule, active: true, lastTriggeredAt: now }
    triggered.push({ rule: fired, rate })
    return fired
  })
  return { rules: changed ? next : rules, triggered, changed }
}
