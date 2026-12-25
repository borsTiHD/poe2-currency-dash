import type { AlertChannelType, AlertCondition, AlertRuleEntry, AlertRuleErrors, ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_TARGET_ID, EXCHANGE_TYPES, TRACKED_ITEMS_TYPE, isUniqueItemType } from '~~/shared/types/constants'
import { ALERT_CONDITIONS, isChangeAlertCondition, isGggAlertCondition } from '~~/shared/utils/alertConditions'
import { MAX_CONFIG_ID_LENGTH, isConfigEntryId, slug, suggestConfigEntryId } from '~~/shared/utils/configEntryId'

export const ALERT_CHANNEL_TYPES: readonly AlertChannelType[] = ['discord', 'ntfy', 'generic']
export const DEFAULT_ALERT_COOLDOWN_MINUTES = 60
export const DEFAULT_ALERT_WINDOW_HOURS = 24
export const MAX_ALERT_WINDOW_HOURS = 24 * 365
/** Longest cooldown the form and the admin API accept. */
export const MAX_ALERT_COOLDOWN_MINUTES = 60 * 24 * 365
export const MAX_ALERT_LABEL_LENGTH = 120
/** League names, item ids and channel ids. */
export const MAX_ALERT_TEXT_LENGTH = 200

/** Every field except the id, which never changes after a rule was created. */
const EDITABLE_FIELDS = [
  'label', 'league', 'type', 'itemId', 'targetId', 'condition', 'value', 'windowHours', 'cooldownMinutes', 'channels', 'enabled'
] as const satisfies ReadonlyArray<Exclude<keyof AlertRuleEntry, 'id'>>

/** Fields that decide what is checked: after a change of one of them the stored state belongs to another rule. */
const TRIGGER_FIELDS = ['league', 'type', 'itemId', 'targetId', 'condition', 'value', 'windowHours'] as const satisfies ReadonlyArray<keyof AlertRuleEntry>

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function trimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Unique items and tracked items are not traded on the GGG Currency Exchange. */
export function supportsGggAlerts(type: string): boolean {
  return type !== TRACKED_ITEMS_TYPE && !isUniqueItemType(type)
}

export type AlertRuleReading = { rule: AlertRuleEntry, problem?: undefined } | { rule: null, problem: string }

/** Tolerant reading of a rule of `alerts.json`: defaults for missing values, `problem` names why it is unusable. */
export function readAlertRule(raw: unknown): AlertRuleReading {
  const unusable = (problem: string): AlertRuleReading => ({ rule: null, problem })
  if (!isRecord(raw)) return unusable('not an object')
  const id = trimmed(raw.id)
  if (!id) return unusable('missing id')
  const type = trimmed(raw.type) || 'Currency'
  if (!(EXCHANGE_TYPES as string[]).includes(type)) return unusable(`unknown type "${type}"`)
  const itemId = trimmed(raw.itemId)
  if (!itemId) return unusable('missing itemId')
  const targetId = trimmed(raw.targetId) || DEFAULT_TARGET_ID
  if (targetId === itemId) return unusable('itemId and targetId must differ')
  const condition = trimmed(raw.condition) as AlertCondition
  if (!ALERT_CONDITIONS.includes(condition)) return unusable(`condition must be one of ${ALERT_CONDITIONS.join(', ')}`)
  if (isGggAlertCondition(condition) && !supportsGggAlerts(type)) {
    return unusable(`${condition} needs a category traded on the GGG Currency Exchange, not "${type}"`)
  }
  const value = typeof raw.value === 'number' ? raw.value : Number.NaN
  if (!Number.isFinite(value)) return unusable('value must be a number')
  if (!isChangeAlertCondition(condition) && value <= 0) return unusable(`value must be positive for ${condition}`)
  if (isChangeAlertCondition(condition) && (value === 0 || value <= -100)) return unusable(`${condition} value must be non-zero and above -100`)

  let windowHours: number | undefined
  if (condition === 'changePercent') {
    const rawWindow = raw.windowHours === undefined ? DEFAULT_ALERT_WINDOW_HOURS : Number(raw.windowHours)
    if (!Number.isFinite(rawWindow) || rawWindow <= 0) return unusable('windowHours must be a positive number')
    windowHours = Math.min(MAX_ALERT_WINDOW_HOURS, rawWindow)
  }
  const cooldown = raw.cooldownMinutes === undefined ? DEFAULT_ALERT_COOLDOWN_MINUTES : Number(raw.cooldownMinutes)
  const label = trimmed(raw.label)
  const league = trimmed(raw.league)
  return {
    rule: {
      id,
      ...(label ? { label } : {}),
      ...(league ? { league } : {}),
      type: type as ExchangeType,
      itemId,
      targetId,
      condition,
      value,
      ...(windowHours !== undefined ? { windowHours } : {}),
      cooldownMinutes: Number.isFinite(cooldown) && cooldown >= 0 ? cooldown : DEFAULT_ALERT_COOLDOWN_MINUTES,
      channels: Array.isArray(raw.channels) ? Array.from(new Set(raw.channels.map(trimmed).filter(Boolean))) : [],
      enabled: raw.enabled !== false
    }
  }
}

export type AlertRuleListEntry
  = | { index: number, status: 'ok', rule: AlertRuleEntry }
    | { index: number, status: 'duplicate' | 'invalid', id: string | null, label: string | null }

/** Rules in file order. With a repeated id none of them is `ok`: a change could not tell which one is meant. */
export function classifyAlertRules(list: readonly unknown[]): AlertRuleListEntry[] {
  const readings = list.map(raw => readAlertRule(raw).rule)
  const counts = new Map<string, number>()
  for (const rule of readings) {
    if (rule) counts.set(rule.id, (counts.get(rule.id) ?? 0) + 1)
  }
  return list.map((raw, index) => {
    const rule = readings[index]
    if (rule && counts.get(rule.id) === 1) return { index, status: 'ok', rule }
    const record = isRecord(raw) ? raw : {}
    return { index, status: rule ? 'duplicate' : 'invalid', id: trimmed(record.id) || null, label: trimmed(record.label) || null }
  })
}

/**
 * Strict check of a rule from the admin area against the channel ids it may use. `rule` is only complete without
 * errors; unknown fields and a window of conditions without one are dropped.
 */
export function validateAlertRule(input: unknown, channelIds: readonly string[]): { rule: AlertRuleEntry, errors: AlertRuleErrors } {
  const raw = isRecord(input) ? input : {}
  const errors: AlertRuleErrors = {}

  const text = (field: 'id' | 'label' | 'league' | 'itemId' | 'targetId', maxLength: number): string => {
    const value = raw[field]
    if (value === undefined || value === null) return ''
    if (typeof value !== 'string' || /\p{Cc}/u.test(value)) {
      errors[field] = 'invalid'
      return ''
    }
    if (value.trim().length > maxLength) errors[field] = 'tooLong'
    return value.trim()
  }

  const id = text('id', MAX_CONFIG_ID_LENGTH)
  if (!id) errors.id ??= 'required'
  else if (!isConfigEntryId(id)) errors.id ??= 'idFormat'
  const label = text('label', MAX_ALERT_LABEL_LENGTH)
  const league = text('league', MAX_ALERT_TEXT_LENGTH)

  const type = EXCHANGE_TYPES.find(entry => entry === raw.type)
  if (!type) errors.type = 'invalid'
  const itemId = text('itemId', MAX_ALERT_TEXT_LENGTH)
  if (!itemId) errors.itemId ??= 'required'
  const targetId = text('targetId', MAX_ALERT_TEXT_LENGTH)
  if (!targetId) errors.targetId ??= 'required'
  else if (targetId === itemId) errors.targetId ??= 'sameItem'

  const condition = ALERT_CONDITIONS.find(entry => entry === raw.condition)
  if (!condition) errors.condition = 'invalid'
  else if (type && isGggAlertCondition(condition) && !supportsGggAlerts(type)) errors.condition = 'notOnExchange'

  const value = typeof raw.value === 'number' ? raw.value : Number.NaN
  // An empty number field of the form is `NaN`.
  if (raw.value === undefined || raw.value === null || Number.isNaN(raw.value)) errors.value = 'required'
  else if (!Number.isFinite(value)) errors.value = 'invalid'
  else if (condition && isChangeAlertCondition(condition)) {
    if (value === 0 || value <= -100) errors.value = 'changeRange'
  } else if (value <= 0) errors.value = 'positive'

  const number = (field: 'windowHours' | 'cooldownMinutes', fallback: number, valid: (value: number) => boolean): number => {
    const entry = raw[field]
    if (entry === undefined || entry === null) return fallback
    if (typeof entry === 'number' && valid(entry)) return entry
    errors[field] = 'range'
    return fallback
  }
  const windowHours = condition === 'changePercent'
    ? number('windowHours', DEFAULT_ALERT_WINDOW_HOURS, hours => hours > 0 && hours <= MAX_ALERT_WINDOW_HOURS)
    : undefined

  const channels = Array.isArray(raw.channels) ? Array.from(new Set(raw.channels.map(trimmed).filter(Boolean))) : []
  if (!channels.length) errors.channels = 'required'
  else if (channels.some(channel => !channelIds.includes(channel))) errors.channels = 'unknownChannel'

  if (raw.enabled !== undefined && raw.enabled !== null && typeof raw.enabled !== 'boolean') errors.enabled = 'invalid'

  return {
    rule: {
      id,
      ...(label ? { label } : {}),
      ...(league ? { league } : {}),
      type: type ?? 'Currency',
      itemId,
      targetId,
      condition: condition ?? 'above',
      value,
      ...(windowHours !== undefined ? { windowHours } : {}),
      cooldownMinutes: number('cooldownMinutes', DEFAULT_ALERT_COOLDOWN_MINUTES, minutes => minutes >= 0 && minutes <= MAX_ALERT_COOLDOWN_MINUTES),
      channels,
      enabled: raw.enabled !== false
    },
    errors
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((entry, index) => entry === b[index])
  return a === b
}

/** File entry with the changed fields only: unknown fields and values that mean the same stay as they were written. */
export function mergeAlertRuleEntry(raw: unknown, next: AlertRuleEntry): Record<string, unknown> {
  const entry = new Map(Object.entries(isRecord(raw) ? raw : { id: next.id }))
  const current = readAlertRule(raw).rule
  for (const field of EDITABLE_FIELDS) {
    if (current && sameValue(current[field], next[field])) continue
    if (next[field] === undefined) entry.delete(field)
    else entry.set(field, next[field])
  }
  return Object.fromEntries(entry)
}

export function changesAlertTrigger(before: AlertRuleEntry, after: AlertRuleEntry): boolean {
  return TRIGGER_FIELDS.some(field => before[field] !== after[field])
}

/** Id like `divine-above-300-exalted` from the rule, with a number when it is already taken. */
export function suggestAlertRuleId(rule: Pick<AlertRuleEntry, 'itemId' | 'targetId' | 'condition' | 'value' | 'windowHours'>, taken: readonly string[]): string {
  if (!Number.isFinite(rule.value)) return ''
  const value = slug(String(Math.abs(rule.value)))
  const direction = rule.value < 0
  const suffixes: Record<AlertCondition, string> = {
    above: `above-${value}-${slug(rule.targetId).slice(0, 20)}`,
    below: `below-${value}-${slug(rule.targetId).slice(0, 20)}`,
    changePercent: `${direction ? 'drop' : 'rise'}-${value}-percent-${slug(String(rule.windowHours ?? DEFAULT_ALERT_WINDOW_HOURS))}h`,
    gggVolumeChange: `volume-${direction ? 'down' : 'up'}-${value}-percent`,
    gggStockBelow: `supply-below-${value}`,
    gggSwingAbove: `swing-above-${value}-percent`
  }
  return suggestConfigEntryId(rule.itemId, suffixes[rule.condition].replace(/-+$/, ''), taken)
}
