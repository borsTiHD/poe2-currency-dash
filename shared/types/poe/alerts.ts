import type { ExchangeType } from './exchange'

export type AlertPriceCondition = 'above' | 'below' | 'changePercent'
/** Conditions on GGG Currency Exchange data, checked after every stored exchange hour. */
export type AlertGggCondition = 'gggVolumeChange' | 'gggStockBelow' | 'gggSwingAbove'
export type AlertCondition = AlertPriceCondition | AlertGggCondition
export type AlertChannelType = 'discord' | 'ntfy' | 'generic'

export interface AlertRule {
  id: string
  label?: string
  league?: string
  type: ExchangeType
  itemId: string
  targetId: string
  condition: AlertCondition
  value: number
  windowHours?: number
  cooldownMinutes: number
  channels: string[]
}

export interface AlertRuleState {
  league: string
  active: boolean
  lastValue: number | null
  lastCheckedAt: number
  lastTriggeredAt: number | null
  lastDeliveredAt: number | null
  lastError: string | null
}

/** Rule as written in `alerts.json`: disabled ones included, `channels` may name channels that are off or missing. */
export interface AlertRuleEntry extends AlertRule {
  enabled: boolean
}

export type AlertRuleField = keyof AlertRuleEntry
export type AlertRuleErrorCode = 'required' | 'invalid' | 'tooLong' | 'range' | 'positive' | 'changeRange' | 'sameItem' | 'notOnExchange' | 'unknownChannel' | 'idFormat' | 'taken' | 'limit'
export type AlertRuleErrors = Partial<Record<AlertRuleField, AlertRuleErrorCode>>

export interface AlertsInfo {
  enabled: boolean
  configPath: string
  channels: Array<{ id: string, type: AlertChannelType }>
  rules: Array<AlertRule & { states: AlertRuleState[] }>
}
