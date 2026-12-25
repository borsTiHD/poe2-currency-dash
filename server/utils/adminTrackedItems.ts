import type { AdminTrackedItemRetry, AdminTrackedItemsResponse, TrackedItemErrors, TrackedItemProfile } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { changesTrackedItemSearch, classifyTrackedItems, mergeTrackedItemEntry, validateTrackedItem } from '~~/shared/utils/trackedItems'
import { adminError } from '~~/server/utils/adminRequest'
import { ConfigFileError, readConfigFile, updateConfigFile } from '~~/server/utils/configFileStore'
import { redactErrorText } from '~~/server/utils/diagnosticRedaction'
import { invalidateExchangeCache } from '~~/server/utils/exchangeCache'
import { resolveMaxTrackedItems } from '~~/server/utils/limits'
import { TRADE_SNAPSHOT_TASK } from '~~/server/utils/schedulerDiagnostics'
import { listSchedulerRetries } from '~~/server/utils/schedulerRetryQueue'
import { nextIntervalStart } from '~~/server/utils/schedulerSchedule'
import { serverLog } from '~~/server/utils/serverLog'
import {
  ensureTrackedItemsConfigFile,
  resolveTrackedItemsConfigPath,
  resolveTradeEnabled,
  resolveTradeItemIntervalMinutes
} from '~~/server/utils/tradeConfig'
import { readTrackedItemQuoteKeys } from '~~/server/utils/tradeItemQuotes'
import { readRefreshingTrackedItems, requestTrackedItemRefresh } from '~~/server/utils/tradeItemRefresh'

/** Raw entries of the file; null when `items` is something else than a list, which is never overwritten. */
function rawItems(data: Record<string, unknown>): unknown[] | null {
  if (data.items === undefined) return []
  return Array.isArray(data.items) ? data.items : null
}

async function readQuoteKeys() {
  try {
    return await readTrackedItemQuoteKeys()
  } catch (err) {
    serverLog.warn('[admin] stored quotes of the tracked items cannot be read', err)
    return []
  }
}

async function readRetries(): Promise<AdminTrackedItemRetry[]> {
  try {
    return (await listSchedulerRetries(TRADE_SNAPSHOT_TASK)).map(item => ({
      id: item.queryKey,
      league: item.league,
      error: redactErrorText(item.lastError ?? ''),
      nextRetryAt: item.nextRetryAt
    }))
  } catch (err) {
    serverLog.warn('[admin] retry queue of the tracked items cannot be read', err)
    return []
  }
}

export async function readAdminTrackedItems(now = Date.now()): Promise<AdminTrackedItemsResponse> {
  try {
    await ensureTrackedItemsConfigFile()
  } catch (err) {
    serverLog.warn('[admin] the tracked items config cannot be created', err)
  }
  const configPath = resolveTrackedItemsConfigPath()
  const file = await readConfigFile(configPath)
  const list = file.data ? rawItems(file.data) : null
  const entries = classifyTrackedItems(list ?? [])
  const tradeEnabled = resolveTradeEnabled()
  const intervalMinutes = resolveTradeItemIntervalMinutes()
  return {
    version: file.version,
    status: file.data && !list ? 'invalid' : file.status,
    configPath,
    tradeEnabled,
    items: entries.flatMap(entry => entry.status === 'ok' ? [entry.profile] : []),
    fileOnly: entries.flatMap((entry) => {
      if (entry.status === 'ok') return []
      const { id, label } = entry.status === 'duplicate' ? entry.profile : entry
      return [{ position: entry.index + 1, id, label: label ?? null, reason: entry.status }]
    }),
    idsWithHistory: Array.from(new Set((await readQuoteKeys()).map(key => key.profileId))),
    maxActive: resolveMaxTrackedItems(),
    intervalMinutes,
    nextRunAt: tradeEnabled ? nextIntervalStart(now, intervalMinutes) : null,
    refreshing: readRefreshingTrackedItems(),
    retries: tradeEnabled ? await readRetries() : []
  }
}

const FILE_ERROR_STATUS: Record<ConfigFileError['code'], number> = {
  conflict: 409,
  readOnly: 409,
  invalid: 409,
  unreadable: 409,
  writeFailed: 500
}

/**
 * Applies `change` to the raw entries, stores the file and drops cached prices of the category. `refreshId` names
 * the item whose price has to be fetched because of the change.
 */
async function changeItems(
  version: unknown,
  change: (items: unknown[]) => { items: unknown[], refreshId?: string }
): Promise<AdminTrackedItemsResponse> {
  let refreshId: string | undefined
  if (typeof version !== 'string' || !version) throw createError({ statusCode: 400, statusMessage: 'Missing version' })
  try {
    await updateConfigFile(resolveTrackedItemsConfigPath(), version, (data) => {
      const items = rawItems(data)
      if (!items) throw new ConfigFileError('invalid')
      const changed = change(items)
      refreshId = changed.refreshId
      return { ...data, items: changed.items }
    })
  } catch (err) {
    if (!(err instanceof ConfigFileError)) throw err
    if (err.code === 'writeFailed') serverLog.error('[admin] tracked items config could not be written', err.cause)
    throw adminError(FILE_ERROR_STATUS[err.code], 'Config file not changed', { code: err.code })
  }
  if (refreshId !== undefined) requestTrackedItemRefresh(refreshId)
  const leagues = new Set((await readQuoteKeys()).map(key => key.league))
  await Promise.all(Array.from(leagues, league => invalidateExchangeCache(league, TRACKED_ITEMS_TYPE)))
  return await readAdminTrackedItems()
}

function refuse(errors: TrackedItemErrors): never {
  throw adminError(422, 'Invalid item', { code: 'validation', errors })
}

function parseItem(input: unknown): TrackedItemProfile {
  const { profile, errors } = validateTrackedItem(input)
  if (Object.keys(errors).length) refuse(errors)
  return profile
}

/** Only counts when an item becomes active: a longer list written by hand stays editable. */
function assertRoomForActiveItem(items: unknown[]): void {
  const active = classifyTrackedItems(items).filter(entry => entry.status === 'ok' && entry.profile.enabled).length
  if (active >= resolveMaxTrackedItems()) refuse({ enabled: 'limit' })
}

function findItem(items: unknown[], id: string): { index: number, profile: TrackedItemProfile } {
  for (const entry of classifyTrackedItems(items)) {
    if (entry.status === 'ok' && entry.profile.id === id) return entry
  }
  throw createError({ statusCode: 404, statusMessage: 'Unknown item' })
}

function hasId(entry: unknown, id: string): boolean {
  const value = (entry as { id?: unknown } | null)?.id
  return typeof value === 'string' && value.trim() === id
}

export async function createTrackedItem(body: Record<string, unknown>): Promise<AdminTrackedItemsResponse> {
  const item = parseItem(body.item)
  const response = await changeItems(body.version, (items) => {
    // Unusable entries count too: after a repair in the file there would be two items with this id.
    if (items.some(entry => hasId(entry, item.id))) refuse({ id: 'taken' })
    if (item.enabled) assertRoomForActiveItem(items)
    return { items: [...items, mergeTrackedItemEntry(null, item)], refreshId: item.enabled ? item.id : undefined }
  })
  serverLog.info(`[admin] tracked item "${item.id}" created`)
  return response
}

export async function updateTrackedItem(id: string, body: Record<string, unknown>): Promise<AdminTrackedItemsResponse> {
  const { item, enabled } = body
  if (item === undefined && typeof enabled !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'Nothing to change' })
  const response = await changeItems(body.version, (items) => {
    const { index, profile } = findItem(items, id)
    const next = item === undefined ? { ...profile, enabled: enabled as boolean } : parseChangedItem(item, id)
    if (next.enabled && !profile.enabled) assertRoomForActiveItem(items)
    return {
      items: items.map((entry, position) => position === index ? mergeTrackedItemEntry(entry, next) : entry),
      // A renamed or unchanged item keeps its price.
      refreshId: next.enabled && (!profile.enabled || changesTrackedItemSearch(profile, next)) ? id : undefined
    }
  })
  serverLog.info(`[admin] tracked item "${id}" changed`)
  return response
}

/** The id stays; ids written by hand do not have to follow the rules for new ones. */
function parseChangedItem(item: unknown, id: string): TrackedItemProfile {
  const { profile, errors } = validateTrackedItem(item)
  const { id: _ignored, ...others } = errors
  if (Object.keys(others).length) refuse(others)
  return { ...profile, id }
}

export async function deleteTrackedItem(id: string, version: unknown): Promise<AdminTrackedItemsResponse> {
  const response = await changeItems(version, (items) => {
    const { index } = findItem(items, id)
    return { items: items.filter((_, position) => position !== index) }
  })
  serverLog.info(`[admin] tracked item "${id}" deleted`)
  return response
}
