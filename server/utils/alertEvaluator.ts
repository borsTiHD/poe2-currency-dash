import type { AlertRule } from '~~/shared/types/poe'
import { loadAlertsConfig, resolveAlertsEnabled } from '~~/server/utils/alertConfig'
import { readAlertStates, writeAlertCheck } from '~~/server/utils/alertState'
import { enqueueAlertDelivery, type AlertTrigger } from '~~/server/utils/alertNotifier'
import { readSnapshots, type StoredSnapshot } from '~~/server/utils/snapshotStore'

const HOUR_MS = 60 * 60 * 1000
/** A change alert needs a baseline that covers at least this share of its window. */
export const ALERT_WINDOW_MIN_COVERAGE = 0.75

function crossRate(rates: Record<string, number>, rule: AlertRule): number | null {
  const item = rates[rule.itemId]
  const target = rates[rule.targetId]
  if (!item || !target || !Number.isFinite(item) || !Number.isFinite(target) || item <= 0 || target <= 0) return null
  const rate = item / target
  return Number.isFinite(rate) && rate > 0 ? rate : null
}

async function readBaselineRate(snapshot: StoredSnapshot, rule: AlertRule): Promise<number | null> {
  const windowMs = (rule.windowHours ?? 24) * HOUR_MS
  const since = snapshot.t - windowMs
  const latestAllowed = snapshot.t - windowMs * ALERT_WINDOW_MIN_COVERAGE
  const ids = [rule.itemId, rule.targetId]
  const [first] = await readSnapshots(snapshot.league, snapshot.type, since, ids, { until: latestAllowed, limit: 1 })
  if (!first) return null
  const firstRate = crossRate(first.rates, rule)
  if (firstRate !== null) return firstRate
  const history = await readSnapshots(snapshot.league, snapshot.type, first.t + 1, ids, { until: latestAllowed })
  for (const record of history) {
    const rate = crossRate(record.rates, rule)
    if (rate !== null) return rate
  }
  return null
}

function conditionMet(rule: AlertRule, value: number): boolean {
  switch (rule.condition) {
    case 'above': return value > rule.value
    case 'below': return value < rule.value
    case 'changePercent': return rule.value > 0 ? value >= rule.value : value <= rule.value
  }
}

/**
 * Checks every matching rule against a freshly stored snapshot. A rule triggers when its
 * condition starts to hold (it has to stop holding before it can trigger again) and its
 * cooldown has passed; deliveries are queued and never awaited here.
 */
export async function evaluateAlertsForSnapshot(snapshot: StoredSnapshot): Promise<AlertTrigger[]> {
  if (!resolveAlertsEnabled()) return []
  const config = await loadAlertsConfig()
  const rules = config.rules.filter(rule => rule.type === snapshot.type && (!rule.league || rule.league === snapshot.league))
  if (!rules.length) return []

  const states = new Map((await readAlertStates({ league: snapshot.league, ruleIds: rules.map(rule => rule.id) }))
    .map(state => [state.ruleId, state]))
  const triggers: AlertTrigger[] = []

  for (const rule of rules) {
    const rate = crossRate(snapshot.rates, rule)
    if (rate === null) continue
    let value = rate
    let baseline: number | undefined
    if (rule.condition === 'changePercent') {
      const baselineRate = await readBaselineRate(snapshot, rule)
      if (baselineRate === null) continue
      baseline = baselineRate
      value = (rate / baselineRate - 1) * 100
    }

    const previous = states.get(rule.id)
    const met = conditionMet(rule, value)
    const cooldownPassed = !previous?.lastTriggeredAt
      || snapshot.t - previous.lastTriggeredAt >= rule.cooldownMinutes * 60_000
    const trigger = met && !previous?.active && cooldownPassed
    const active = met && (Boolean(previous?.active) || trigger)

    await writeAlertCheck({
      league: snapshot.league,
      ruleId: rule.id,
      active,
      lastValue: value,
      checkedAt: snapshot.t,
      ...(trigger ? { triggeredAt: snapshot.t } : {})
    })
    if (!trigger) continue

    const result: AlertTrigger = { rule, league: snapshot.league, type: snapshot.type, value, rate, baseline, triggeredAt: snapshot.t }
    triggers.push(result)
    enqueueAlertDelivery(result, rule.channels.map(id => config.channels.get(id)!).filter(Boolean))
  }
  return triggers
}
