import type { AlertRule, AlertRuleEntry, AlertRuleState } from '~~/shared/types/poe'
import { DEFAULT_ALERT_WINDOW_HOURS } from '~~/shared/utils/alertRules'
import { alertSentence } from '~/utils/alertRuleForm'
import { formatRate } from '~/utils/rates'

/** Wording of server alerts, shared by the server info and the admin area. */
export function useAlertTexts() {
  const { t, locale } = useI18n()

  function signed(value: number): string {
    return `${value > 0 ? '+' : ''}${formatRate(value)}`
  }

  /** Thresholds are shown as they were entered, small rates included. */
  function exact(value: number): string {
    return value.toLocaleString(locale.value, { maximumSignificantDigits: 12 })
  }

  /** The value a rule was last compared with. */
  function valueLabel(rule: Pick<AlertRule, 'condition'>, state: Pick<AlertRuleState, 'lastValue'>, target: string): string {
    if (state.lastValue === null) return '—'
    switch (rule.condition) {
      case 'changePercent':
      case 'gggVolumeChange':
        return `${signed(state.lastValue)} %`
      case 'gggSwingAbove':
        return `${formatRate(state.lastValue)} %`
      case 'gggStockBelow':
        return t('serverInfo.alerts.units', { value: Math.round(state.lastValue).toLocaleString(locale.value) })
      default:
        return `${formatRate(state.lastValue)} ${target}`
    }
  }

  /** The condition as a sentence that leaves no doubt about direction and unit. */
  function sentence(rule: Pick<AlertRuleEntry, 'condition' | 'value' | 'windowHours'>, item: string, target: string): string {
    return t(`admin.alerts.sentence.${alertSentence(rule)}`, {
      item,
      target,
      value: exact(Math.abs(rule.value)),
      hours: exact(rule.windowHours ?? DEFAULT_ALERT_WINDOW_HOURS)
    })
  }

  return { signed, exact, valueLabel, sentence }
}
