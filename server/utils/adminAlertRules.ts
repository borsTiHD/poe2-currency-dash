import type { AdminAlertRule, AdminAlertRulesResponse, AlertChannelTestResponse, AlertRuleEntry, AlertRuleErrors } from '~~/shared/types/poe'
import { changesAlertTrigger, classifyAlertRules, mergeAlertRuleEntry, validateAlertRule } from '~~/shared/utils/alertRules'
import { changeAdminConfigFile, hasEntryId } from '~~/server/utils/adminConfigFile'
import { adminError } from '~~/server/utils/adminRequest'
import {
  ensureAlertsConfigFile,
  listAlertChannels,
  loadAlertsConfig,
  resetAlertsConfigCache,
  resolveAlertsConfigPath,
  resolveAlertsEnabled
} from '~~/server/utils/alertConfig'
import { sendTestMessage } from '~~/server/utils/alertNotifier'
import { deleteAlertStates, groupAlertStates, readAlertStates } from '~~/server/utils/alertState'
import { alertSubject } from '~~/server/utils/alertSubjects'
import { ConfigFileError, readConfigFile } from '~~/server/utils/configFileStore'
import { redactErrorText } from '~~/server/utils/diagnosticRedaction'
import { readItemCatalog } from '~~/server/utils/itemCatalog'
import { resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveAlertLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'
import { isRecord } from '~~/shared/utils/values'

/** Raw rules of the file; null when `rules` is something else than a list, which is never overwritten. */
function rawRules(data: Record<string, unknown>): unknown[] | null {
  if (data.rules === undefined) return []
  return Array.isArray(data.rules) ? data.rules : null
}

async function readStates(rules: AlertRuleEntry[]) {
  try {
    return groupAlertStates(rules, await readAlertStates({ ruleIds: rules.map(rule => rule.id) }))
  } catch (err) {
    serverLog.warn('[admin] states of the alert rules cannot be read', err)
    return new Map<string, never>()
  }
}

type Catalog = Awaited<ReturnType<typeof readItemCatalog>>

/** Reads every item catalog the rules need once; rules for all leagues use the first recorded one. */
async function createCatalogLookup(rules: AlertRuleEntry[]): Promise<(rule: AlertRuleEntry) => Promise<Catalog>> {
  const fallback = rules.some(rule => !rule.league) ? (await resolveRecordedLeagues())?.[0] : undefined
  const catalogs = new Map<string, Promise<Catalog>>()
  return (rule) => {
    const league = rule.league ?? fallback
    if (!league) return Promise.resolve<Catalog>(new Map())
    const key = JSON.stringify([league, rule.type])
    let catalog = catalogs.get(key)
    if (!catalog) {
      catalog = readItemCatalog(league, rule.type).catch((err): Catalog => {
        serverLog.warn('[admin] item names of the alert rules cannot be read', err)
        return new Map()
      })
      catalogs.set(key, catalog)
    }
    return catalog
  }
}

async function describeRules(rules: AlertRuleEntry[]): Promise<AdminAlertRule[]> {
  const [states, catalogOf] = await Promise.all([readStates(rules), createCatalogLookup(rules)])
  return await Promise.all(rules.map(async (rule) => {
    const catalog = await catalogOf(rule)
    const { id: _itemId, ...item } = alertSubject(catalog, rule.itemId, false)
    const { id: _targetId, ...target } = alertSubject(catalog, rule.targetId, true)
    return {
      ...rule,
      item,
      target,
      states: (states.get(rule.id) ?? []).map(state => ({ ...state, lastError: state.lastError && redactErrorText(state.lastError) }))
    }
  }))
}

export async function readAdminAlertRules(): Promise<AdminAlertRulesResponse> {
  const enabled = resolveAlertsEnabled()
  if (enabled) {
    try {
      await ensureAlertsConfigFile()
    } catch (err) {
      serverLog.warn('[admin] the alerts config cannot be created', err)
    }
  }
  const configPath = resolveAlertsConfigPath()
  const file = await readConfigFile(configPath)
  const list = file.data ? rawRules(file.data) : null
  const entries = classifyAlertRules(list ?? [])
  return {
    version: file.version,
    status: file.data && !list ? 'invalid' : file.status,
    configPath,
    enabled,
    channels: listAlertChannels(file.data?.channels),
    rules: await describeRules(entries.flatMap(entry => entry.status === 'ok' ? [entry.rule] : [])),
    fileOnly: entries.flatMap(entry => entry.status === 'ok'
      ? []
      : [{ position: entry.index + 1, id: entry.id, label: entry.label, reason: entry.status }]),
    maxRules: resolveAlertLimits().maxRules
  }
}

interface RuleChange {
  rules: unknown[]
  /** Rule whose stored state no longer belongs to it. */
  resetId?: string
}

/** Applies `change` to the raw rules and stores the file; the next check uses the new rules. */
async function changeRules(version: unknown, change: (rules: unknown[], channelIds: string[]) => RuleChange): Promise<AdminAlertRulesResponse> {
  let resetId: string | undefined
  await changeAdminConfigFile(resolveAlertsConfigPath(), version, (data) => {
    const rules = rawRules(data)
    if (!rules) throw new ConfigFileError('invalid')
    const changed = change(rules, isRecord(data.channels) ? Object.keys(data.channels) : [])
    resetId = changed.resetId
    return { ...data, rules: changed.rules }
  })
  resetAlertsConfigCache()
  if (resetId !== undefined) {
    await deleteAlertStates(resetId).catch((err) => {
      serverLog.error(`[admin] old state of alert rule "${resetId}" could not be deleted`, err)
    })
  }
  return await readAdminAlertRules()
}

function refuse(errors: AlertRuleErrors): never {
  throw adminError(422, 'Invalid rule', { code: 'validation', errors })
}

/** Only counts when a rule is turned on: a longer list written by hand stays editable. */
function assertRoomForActiveRule(rules: unknown[]): void {
  const active = classifyAlertRules(rules).filter(entry => entry.status === 'ok' && entry.rule.enabled).length
  if (active >= resolveAlertLimits().maxRules) refuse({ enabled: 'limit' })
}

function findRule(rules: unknown[], id: string): { index: number, rule: AlertRuleEntry } {
  for (const entry of classifyAlertRules(rules)) {
    if (entry.status === 'ok' && entry.rule.id === id) return entry
  }
  throw createError({ statusCode: 404, statusMessage: 'Unknown rule' })
}

export async function createAlertRule(body: Record<string, unknown>): Promise<AdminAlertRulesResponse> {
  let id = ''
  const response = await changeRules(body.version, (rules, channelIds) => {
    const { rule, errors } = validateAlertRule(body.rule, channelIds)
    // Unusable entries count too: after a repair in the file there would be two rules with this id.
    if (!errors.id && rules.some(entry => hasEntryId(entry, rule.id))) errors.id = 'taken'
    if (Object.keys(errors).length) refuse(errors)
    if (rule.enabled) assertRoomForActiveRule(rules)
    id = rule.id
    // A rule removed by hand leaves its state behind.
    return { rules: [...rules, mergeAlertRuleEntry(null, rule)], resetId: id }
  })
  serverLog.info(`[admin] alert rule "${id}" created`)
  return response
}

export async function updateAlertRule(id: string, body: Record<string, unknown>): Promise<AdminAlertRulesResponse> {
  const { rule: input, enabled } = body
  if (input === undefined && typeof enabled !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'Nothing to change' })
  const response = await changeRules(body.version, (rules, channelIds) => {
    const { index, rule } = findRule(rules, id)
    const next = input === undefined
      ? { ...rule, enabled: enabled as boolean }
      : parseChangedRule(input, id, [...channelIds, ...rule.channels])
    if (next.enabled && !rule.enabled) assertRoomForActiveRule(rules)
    return {
      rules: rules.map((entry, position) => position === index ? mergeAlertRuleEntry(entry, next) : entry),
      resetId: changesAlertTrigger(rule, next) ? id : undefined
    }
  })
  serverLog.info(`[admin] alert rule "${id}" changed`)
  return response
}

/** The id stays; ids written by hand do not have to follow the rules for new ones. */
function parseChangedRule(input: unknown, id: string, channelIds: string[]): AlertRuleEntry {
  const { rule, errors } = validateAlertRule(input, channelIds)
  const { id: _ignored, ...others } = errors
  if (Object.keys(others).length) refuse(others)
  return { ...rule, id }
}

export async function deleteAlertRule(id: string, version: unknown): Promise<AdminAlertRulesResponse> {
  const response = await changeRules(version, (rules) => {
    const { index } = findRule(rules, id)
    return { rules: rules.filter((_, position) => position !== index), resetId: id }
  })
  serverLog.info(`[admin] alert rule "${id}" deleted`)
  return response
}

/** Only for channels of the file that are on: the request never carries an address. */
export async function testAlertChannel(id: string): Promise<AlertChannelTestResponse> {
  const channel = resolveAlertsEnabled() ? (await loadAlertsConfig()).channels.get(id) : undefined
  if (!channel) throw createError({ statusCode: 404, statusMessage: 'Unknown or inactive channel' })
  const result = await sendTestMessage(channel)
  serverLog.info(`[admin] test message to alert channel "${id}" ${result.ok ? 'sent' : `failed (${result.reason})`}`)
  return result
}
