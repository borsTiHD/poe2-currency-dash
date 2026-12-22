import type { AlertRule, ExchangeType } from '~~/shared/types/poe'
import {
  GGG_ALERT_BASELINE_DAYS,
  GGG_ALERT_MIN_BASELINE_DAYS,
  isGggAlertCondition
} from '~~/shared/utils/alertConditions'
import { loadAlertsConfig, resolveAlertsEnabled, type AlertsConfig } from '~~/server/utils/alertConfig'
import { pruneAlertStates, readAlertStates, writeAlertCheck, type StoredAlertState } from '~~/server/utils/alertState'
import { enqueueAlertDelivery, type AlertGggDetails, type AlertTrigger } from '~~/server/utils/alertNotifier'
import { resolveAlertSubjects } from '~~/server/utils/alertSubjects'
import { readGggItemDailyAverage } from '~~/server/utils/gggExchangeDays'
import { readGggItemIndexes } from '~~/server/utils/gggExchangeStore'
import type { GggHoursStoredEvent } from '~~/server/utils/gggExchangeTask'
import { resolveGggMetadataId } from '~~/server/utils/gggItemLookup'
import { GGG_HOUR_MS } from '~~/shared/utils/gggItemSeries'
import { GGG_VOLUME_WINDOW_HOURS, readGggLeagueVolumes } from '~~/server/utils/gggVolumes'
import { readLatestSnapshot, readSnapshots, type StoredSnapshot } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'

const HOUR_MS = 60 * 60 * 1000
/** A change alert needs a baseline that covers at least this share of its window. */
export const ALERT_WINDOW_MIN_COVERAGE = 0.75
/** Exchange hours older than this (end of the hour vs. now) are not checked, e.g. after a long outage. */
export const GGG_ALERT_MAX_AGE_MS = 6 * HOUR_MS

const prunedConfigs = new WeakSet<AlertsConfig>()

/** Loads the config and, once per config version, drops stale states of league-bound rules. */
async function loadConfig(): Promise<AlertsConfig> {
  const config = await loadAlertsConfig()
  if (!prunedConfigs.has(config)) {
    prunedConfigs.add(config)
    await pruneAlertStates(config.rules).catch((err) => {
      serverLog.warn('[alerts] failed to prune stale alert states', err)
    })
  }
  return config
}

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
    case 'above':
    case 'gggSwingAbove':
      return value > rule.value
    case 'below':
    case 'gggStockBelow':
      return value < rule.value
    case 'changePercent':
    case 'gggVolumeChange':
      return rule.value > 0 ? value >= rule.value : value <= rule.value
  }
}

interface RuleCheck {
  value: number
  rate?: number
  baseline?: number
  ggg?: AlertGggDetails
}

/**
 * Stores the check and reports whether the rule fires: when its condition starts to hold (it has to stop
 * holding before it can fire again) and its cooldown has passed.
 */
async function recordCheck(rule: AlertRule, league: string, at: number, value: number, previous: StoredAlertState | undefined): Promise<boolean> {
  const met = conditionMet(rule, value)
  const cooldownPassed = !previous?.lastTriggeredAt || at - previous.lastTriggeredAt >= rule.cooldownMinutes * 60_000
  const trigger = met && !previous?.active && cooldownPassed
  const active = met && (Boolean(previous?.active) || trigger)
  await writeAlertCheck({ league, ruleId: rule.id, active, lastValue: value, checkedAt: at, ...(trigger ? { triggeredAt: at } : {}) })
  return trigger
}

async function dispatch(config: AlertsConfig, rule: AlertRule, league: string, type: ExchangeType, at: number, check: RuleCheck): Promise<AlertTrigger> {
  const trigger: AlertTrigger = { rule, league, type, triggeredAt: at, ...check, ...await resolveAlertSubjects(rule, league) }
  enqueueAlertDelivery(trigger, rule.channels.map(id => config.channels.get(id)!).filter(Boolean))
  return trigger
}

async function readStates(league: string, rules: AlertRule[]): Promise<Map<string, StoredAlertState>> {
  return new Map((await readAlertStates({ league, ruleIds: rules.map(rule => rule.id) })).map(state => [state.ruleId, state]))
}

/** Checks every price rule of the snapshot's category and league; deliveries are queued and never awaited here. */
export async function evaluateAlertsForSnapshot(snapshot: StoredSnapshot): Promise<AlertTrigger[]> {
  if (!resolveAlertsEnabled()) return []
  const config = await loadConfig()
  const rules = config.rules.filter(rule => !isGggAlertCondition(rule.condition)
    && rule.type === snapshot.type && (!rule.league || rule.league === snapshot.league))
  if (!rules.length) return []

  const states = await readStates(snapshot.league, rules)
  const triggers: AlertTrigger[] = []
  for (const rule of rules) {
    const rate = crossRate(snapshot.rates, rule)
    if (rate === null) continue
    const check: RuleCheck = { value: rate, rate }
    if (rule.condition === 'changePercent') {
      const baseline = await readBaselineRate(snapshot, rule)
      if (baseline === null) continue
      check.baseline = baseline
      check.value = (rate / baseline - 1) * 100
    }
    if (!await recordCheck(rule, snapshot.league, snapshot.t, check.value, states.get(rule.id))) continue
    triggers.push(await dispatch(config, rule, snapshot.league, snapshot.type, snapshot.t, check))
  }
  return triggers
}

const warnedUnmapped = new Set<string>()

function warnUnmapped(rule: AlertRule, league: string) {
  const key = `${league}\u0000${rule.id}`
  if (warnedUnmapped.has(key)) return
  warnedUnmapped.add(key)
  serverLog.warn(`[alerts] rule "${rule.id}" (${league}): ${rule.type}/${rule.itemId} has no GGG Currency Exchange item, skipped`)
}

async function readCurrentRate(league: string, rule: AlertRule): Promise<number | undefined> {
  try {
    const latest = await readLatestSnapshot(league, rule.type)
    return latest ? crossRate(latest.rates, rule) ?? undefined : undefined
  } catch {
    return undefined
  }
}

/**
 * Checks the GGG Currency Exchange rules of a league after new exchange hours were stored: traded units of the
 * last 24 stored hours vs. the average day before (`gggVolumeChange`), order book supply (`gggStockBelow`) and
 * rate swing (`gggSwingAbove`) of the same 24 hours.
 */
export async function evaluateGggAlerts(event: GggHoursStoredEvent, now = Date.now()): Promise<AlertTrigger[]> {
  if (!resolveAlertsEnabled()) return []
  const config = await loadConfig()
  const rules = config.rules.filter(rule => isGggAlertCondition(rule.condition) && (!rule.league || rule.league === event.league))
  if (!rules.length) return []
  const at = event.latestHour + GGG_HOUR_MS
  if (now - at > GGG_ALERT_MAX_AGE_MS) return []

  const volumes = await readGggLeagueVolumes(event.league, now)
  if (volumes.latestHour === null || volumes.status === 'disabled' || volumes.status === 'notRecorded') return []
  const indexes = await readGggItemIndexes()
  const windowStart = volumes.latestHour - (GGG_VOLUME_WINDOW_HOURS - 1) * GGG_HOUR_MS
  const states = await readStates(event.league, rules)
  const triggers: AlertTrigger[] = []

  for (const rule of rules) {
    const metadataId = await resolveGggMetadataId(event.league, rule.type, rule.itemId, now)
    const idx = metadataId ? indexes.get(metadataId) : undefined
    if (idx === undefined) {
      warnUnmapped(rule, event.league)
      continue
    }
    const key = `${rule.type}:${rule.itemId}`
    const stats = volumes.stats[key]
    const units = volumes.units[key] ?? 0
    const ggg: AlertGggDetails = { hours: volumes.coveredHours, units, stock: stats?.stock ?? null, swing: stats?.swing ?? null }
    let value: number | null = null
    if (rule.condition === 'gggStockBelow') value = ggg.stock
    else if (rule.condition === 'gggSwingAbove') value = ggg.swing
    else if (volumes.coveredHours >= GGG_VOLUME_WINDOW_HOURS * ALERT_WINDOW_MIN_COVERAGE) {
      const baseline = await readGggItemDailyAverage(event.league, idx, windowStart, GGG_ALERT_BASELINE_DAYS, GGG_ALERT_MIN_BASELINE_DAYS)
      if (baseline && baseline.average > 0) {
        const expected = baseline.average * volumes.coveredHours / GGG_VOLUME_WINDOW_HOURS
        value = (units / expected - 1) * 100
        ggg.baselineUnits = baseline.average
        ggg.baselineDays = baseline.days
      }
    }
    if (value === null || !Number.isFinite(value)) continue
    if (!await recordCheck(rule, event.league, at, value, states.get(rule.id))) continue
    const rate = await readCurrentRate(event.league, rule)
    triggers.push(await dispatch(config, rule, event.league, rule.type, at, { value, ggg, ...(rate !== undefined ? { rate } : {}) }))
  }
  return triggers
}
