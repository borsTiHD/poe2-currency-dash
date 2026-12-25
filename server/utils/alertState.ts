import { and, eq, inArray, ne, or } from 'drizzle-orm'
import type { AlertRule, AlertRuleState, AlertsInfo } from '~~/shared/types/poe'
import { useDb } from '~~/server/utils/db'
import { loadAlertsConfig, resolveAlertsConfigPath, resolveAlertsEnabled } from '~~/server/utils/alertConfig'

export interface StoredAlertState extends AlertRuleState {
  ruleId: string
}

function toState(row: {
  league: string
  ruleId: string
  active: boolean
  lastValue: number | null
  lastCheckedAt: number
  lastTriggeredAt: number | null
  lastDeliveredAt: number | null
  lastError: string | null
}): StoredAlertState {
  return {
    league: row.league,
    ruleId: row.ruleId,
    active: Boolean(row.active),
    lastValue: row.lastValue == null ? null : Number(row.lastValue),
    lastCheckedAt: Number(row.lastCheckedAt),
    lastTriggeredAt: row.lastTriggeredAt == null ? null : Number(row.lastTriggeredAt),
    lastDeliveredAt: row.lastDeliveredAt == null ? null : Number(row.lastDeliveredAt),
    lastError: row.lastError ?? null
  }
}

export async function readAlertStates(options: { league?: string, ruleIds?: string[] } = {}): Promise<StoredAlertState[]> {
  const { db, tables: { alertState } } = await useDb()
  const conditions = []
  if (options.league !== undefined) conditions.push(eq(alertState.league, options.league))
  if (options.ruleIds) {
    if (!options.ruleIds.length) return []
    conditions.push(inArray(alertState.ruleId, options.ruleIds))
  }
  const rows = await db
    .select()
    .from(alertState)
    .where(conditions.length ? and(...conditions) : undefined)
  return rows.map(toState)
}

export async function writeAlertCheck(input: {
  league: string
  ruleId: string
  active: boolean
  lastValue: number | null
  checkedAt: number
  triggeredAt?: number
}): Promise<void> {
  const { db, tables: { alertState } } = await useDb()
  const set = {
    active: input.active,
    lastValue: input.lastValue,
    lastCheckedAt: input.checkedAt,
    ...(input.triggeredAt !== undefined ? { lastTriggeredAt: input.triggeredAt } : {})
  }
  await db
    .insert(alertState)
    .values({ league: input.league, ruleId: input.ruleId, ...set })
    .onConflictDoUpdate({ target: [alertState.league, alertState.ruleId], set })
}

export async function writeAlertDelivery(input: {
  league: string
  ruleId: string
  deliveredAt?: number
  error: string | null
}): Promise<void> {
  const { db, tables: { alertState } } = await useDb()
  await db
    .update(alertState)
    .set({
      lastError: input.error,
      ...(input.deliveredAt !== undefined ? { lastDeliveredAt: input.deliveredAt } : {})
    })
    .where(and(eq(alertState.league, input.league), eq(alertState.ruleId, input.ruleId)))
}

/** A rule bound to a league only uses that league's state; other rows are left over from before the league was set. */
export function alertStateApplies(rule: Pick<AlertRule, 'league'>, league: string): boolean {
  return !rule.league || rule.league === league
}

/** Deletes states of league-bound rules that belong to another league. */
export async function pruneAlertStates(rules: AlertRule[]): Promise<void> {
  const bound = rules.filter((rule): rule is AlertRule & { league: string } => Boolean(rule.league))
  if (!bound.length) return
  const { db, tables: { alertState } } = await useDb()
  await db
    .delete(alertState)
    .where(or(...bound.map(rule => and(eq(alertState.ruleId, rule.id), ne(alertState.league, rule.league)))))
}

/** Forgets the states of a rule in all leagues, so its condition counts as not met before the next check. */
export async function deleteAlertStates(ruleId: string): Promise<void> {
  const { db, tables: { alertState } } = await useDb()
  await db.delete(alertState).where(eq(alertState.ruleId, ruleId))
}

/** States by rule id: only leagues the rule applies to, sorted by name. */
export function groupAlertStates(rules: ReadonlyArray<Pick<AlertRule, 'id' | 'league'>>, states: readonly StoredAlertState[]): Map<string, AlertRuleState[]> {
  return new Map(rules.map(rule => [rule.id, states
    .filter(state => state.ruleId === rule.id && alertStateApplies(rule, state.league))
    .map(({ ruleId: _ruleId, ...state }) => state)
    .sort((a, b) => a.league.localeCompare(b.league))]))
}

/** Alert rules (without channel URLs or tokens) plus their per-league state for /api/server-info. */
export async function readAlertsInfo(): Promise<AlertsInfo> {
  const enabled = resolveAlertsEnabled()
  if (!enabled) return { enabled, configPath: resolveAlertsConfigPath(), channels: [], rules: [] }
  const config = await loadAlertsConfig()
  const states = groupAlertStates(config.rules, await readAlertStates({ ruleIds: config.rules.map(rule => rule.id) }))
  return {
    enabled,
    configPath: config.path,
    channels: Array.from(config.channels.values()).map(channel => ({ id: channel.id, type: channel.type })),
    rules: config.rules.map(rule => ({ ...rule, states: states.get(rule.id) ?? [] }))
  }
}
