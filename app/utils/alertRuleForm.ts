import type { AdminAlertChannel, AlertCondition, AlertRuleEntry, ExchangeType, SnapshotRecordingInfo } from '~~/shared/types/poe'
import { DEFAULT_TARGET_ID } from '~~/shared/types/constants'
import { ALERT_CONDITIONS, isChangeAlertCondition, isGggAlertCondition } from '~~/shared/utils/alertConditions'
import { DEFAULT_ALERT_COOLDOWN_MINUTES, DEFAULT_ALERT_WINDOW_HOURS, supportsGggAlerts } from '~~/shared/utils/alertRules'
import { TYPICAL_CURRENCY_IDS } from '~~/shared/utils/typicalCurrencies'

/** Content of a number input; an empty string when it was cleared. */
type NumberInput = number | string | undefined

export interface AlertRuleFormState {
  id: string
  label: string
  /** Empty = all recorded leagues. */
  league: string
  type: ExchangeType
  itemId: string
  targetId: string
  condition: AlertCondition
  /** Sign of a change, so nobody has to type a negative percentage. */
  direction: 'up' | 'down'
  value: NumberInput
  windowHours: NumberInput
  cooldownMinutes: NumberInput
  channels: string[]
  enabled: boolean
}

/** Without a rule: a new one that reports to every channel that is on. */
export function alertRuleToForm(rule: AlertRuleEntry | undefined, channels: readonly AdminAlertChannel[]): AlertRuleFormState {
  return {
    id: rule?.id ?? '',
    label: rule?.label ?? '',
    league: rule?.league ?? '',
    type: rule?.type ?? 'Currency',
    itemId: rule?.itemId ?? '',
    targetId: rule?.targetId ?? DEFAULT_TARGET_ID,
    condition: rule?.condition ?? 'above',
    direction: rule && isChangeAlertCondition(rule.condition) && rule.value < 0 ? 'down' : 'up',
    value: rule && isChangeAlertCondition(rule.condition) ? Math.abs(rule.value) : rule?.value,
    windowHours: rule?.windowHours ?? DEFAULT_ALERT_WINDOW_HOURS,
    cooldownMinutes: rule?.cooldownMinutes ?? DEFAULT_ALERT_COOLDOWN_MINUTES,
    channels: rule ? [...rule.channels] : channels.filter(channel => channel.status === 'active').map(channel => channel.id),
    enabled: rule?.enabled ?? true
  }
}

/** Empty or unusable numbers become `NaN`, which the validation refuses. */
function toNumber(value: NumberInput): number {
  return typeof value === 'number' ? value : Number.NaN
}

export function formToAlertRule(form: AlertRuleFormState): AlertRuleEntry {
  const label = form.label.trim()
  const value = toNumber(form.value)
  return {
    id: form.id.trim(),
    ...(label ? { label } : {}),
    ...(form.league ? { league: form.league } : {}),
    type: form.type,
    itemId: form.itemId,
    targetId: form.targetId,
    condition: form.condition,
    value: isChangeAlertCondition(form.condition) && form.direction === 'down' ? -value : value,
    ...(form.condition === 'changePercent' ? { windowHours: toNumber(form.windowHours) } : {}),
    cooldownMinutes: toNumber(form.cooldownMinutes),
    channels: [...form.channels],
    enabled: form.enabled
  }
}

export function alertConditionsFor(type: ExchangeType): AlertCondition[] {
  return ALERT_CONDITIONS.filter(condition => supportsGggAlerts(type) || !isGggAlertCondition(condition))
}

/** Typical currencies without the item itself, plus another currency that was set in the file. */
export function alertTargetIds(itemId: string, current?: string): string[] {
  const ids: string[] = TYPICAL_CURRENCY_IDS.filter(id => id !== itemId)
  return current && current !== itemId && !ids.includes(current) ? [...ids, current] : ids
}

export type AlertSentence = 'above' | 'below' | 'rise' | 'drop' | 'volumeUp' | 'volumeDown' | 'gggStockBelow' | 'gggSwingAbove'

/** Which sentence describes the rule (`admin.alerts.sentence.*`); its number is always shown without a sign. */
export function alertSentence(rule: Pick<AlertRuleEntry, 'condition' | 'value'>): AlertSentence {
  if (rule.condition === 'changePercent') return rule.value < 0 ? 'drop' : 'rise'
  if (rule.condition === 'gggVolumeChange') return rule.value < 0 ? 'volumeDown' : 'volumeUp'
  return rule.condition
}

export type AlertRuleObstacle = 'channel' | 'exchangeOff' | 'league' | 'category'

/** Why the server would never report this rule, although nothing in it is wrong; null when nothing is known to stop it. */
export function alertRuleObstacle(
  rule: Pick<AlertRuleEntry, 'league' | 'type' | 'condition' | 'channels'>,
  server: { channels: readonly AdminAlertChannel[], recording: SnapshotRecordingInfo, gggExchangeEnabled: boolean }
): AlertRuleObstacle | null {
  if (!rule.channels.some(id => server.channels.some(channel => channel.id === id && channel.status === 'active'))) return 'channel'
  const ggg = isGggAlertCondition(rule.condition)
  if (ggg && !server.gggExchangeEnabled) return 'exchangeOff'
  const { leagues, types } = server.recording
  // Unknown while the current league cannot be determined.
  if (leagues === null) return null
  if (rule.league && !leagues.includes(rule.league)) return 'league'
  return ggg || types.includes(rule.type) ? null : 'category'
}
