import type { AlertCondition, AlertGggCondition, AlertPriceCondition } from '../types/poe'

export const PRICE_ALERT_CONDITIONS: AlertPriceCondition[] = ['above', 'below', 'changePercent']
export const GGG_ALERT_CONDITIONS: AlertGggCondition[] = ['gggVolumeChange', 'gggStockBelow', 'gggSwingAbove']
export const ALERT_CONDITIONS: AlertCondition[] = [...PRICE_ALERT_CONDITIONS, ...GGG_ALERT_CONDITIONS]

/** Traded units of the last 24 stored hours are compared with the average day of up to this many full days before. */
export const GGG_ALERT_BASELINE_DAYS = 7
export const GGG_ALERT_MIN_BASELINE_DAYS = 3

export function isGggAlertCondition(condition: AlertCondition): condition is AlertGggCondition {
  return (GGG_ALERT_CONDITIONS as AlertCondition[]).includes(condition)
}

/** Conditions whose value is a signed percentage: a negative threshold means a drop of at least that much. */
export function isChangeAlertCondition(condition: AlertCondition): boolean {
  return condition === 'changePercent' || condition === 'gggVolumeChange'
}
