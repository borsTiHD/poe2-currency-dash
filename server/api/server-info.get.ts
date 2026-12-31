import type { ExchangeType, SchedulerDiagnosticsResponse, ServerInfoResponse } from '~~/shared/types/poe'
import { resolveDemoEnabled } from '~~/server/utils/demoConfig'
import { resolveExchangeProviderName } from '~~/server/utils/providers'
import { resolveSnapshotIntervalMinutes, resolveSnapshotRetentionDays } from '~~/server/utils/snapshotStore'
import { readSchedulerDiagnostics } from '~~/server/utils/schedulerDiagnostics'
import {
  loadTrackedItemsConfig,
  resolveTrackedItemsConfigPath,
  resolveTradeEnabled,
  resolveTradeItemIntervalMinutes
} from '~~/server/utils/tradeConfig'
import { readAuthSessionInfo } from '~~/server/utils/authSession'
import { serverLog } from '~~/server/utils/serverLog'
import { nextIntervalStart } from '~~/server/utils/schedulerSchedule'
import { assertServerInfoAccess } from '~~/server/utils/serverInfoConfig'
import { resolveDatabaseConfig } from '~~/server/utils/db'
import { readDatabaseSize } from '~~/server/utils/databaseSize'
import { hideConfigFolders, redactDiagnosticErrors } from '~~/server/utils/diagnosticRedaction'
import { readAlertsInfo } from '~~/server/utils/alertState'
import { resolveAlertsConfigPath, resolveAlertsEnabled } from '~~/server/utils/alertConfig'
import { buildSnapshotBudget, parseSnapshotList, resolveSnapshotTypes } from '~~/server/utils/snapshotConfig'
import { resolveConfiguredSnapshotLeagues, resolveRecordedLeagues } from '~~/server/utils/leagues'
import { resolveContactStatus } from '~~/server/utils/userAgent'
import { readGggExchangeStatus } from '~~/server/utils/gggExchangeStatus'
import { readGggPricedTypes } from '~~/server/utils/gggOverview'

function resolveDatabaseDialect(): ServerInfoResponse['database'] {
  try {
    return resolveDatabaseConfig().dialect
  } catch {
    return null
  }
}

export default defineEventHandler(async (event): Promise<ServerInfoResponse> => {
  await assertServerInfoAccess(event)
  setResponseHeader(event, 'cache-control', 'no-store')
  const config = useRuntimeConfig()
  const tradeEnabled = resolveTradeEnabled()
  let trackedConfigPath = resolveTrackedItemsConfigPath()
  let trackedItems: ServerInfoResponse['trackedItems']['items'] = []
  if (tradeEnabled) {
    const loaded = await loadTrackedItemsConfig()
    trackedConfigPath = loaded.path
    trackedItems = loaded.items
  }

  const now = Date.now()
  const snapshotIntervalMinutes = resolveSnapshotIntervalMinutes()
  const tradeIntervalMinutes = resolveTradeItemIntervalMinutes()
  const snapshotLeagues = resolveConfiguredSnapshotLeagues()
  const snapshotTypes = resolveSnapshotTypes()
  let diagnostics: SchedulerDiagnosticsResponse = { exchange: null, trade: null, retryQueue: { exchange: [], trade: [] }, timeline: { exchange: [], trade: [] } }
  try {
    diagnostics = redactDiagnosticErrors(await readSchedulerDiagnostics({
      now,
      intervalMinutes: { exchange: snapshotIntervalMinutes, trade: tradeIntervalMinutes }
    }))
  } catch (err) {
    serverLog.warn('[server-info] failed to read scheduler diagnostics', err)
  }

  let alerts: ServerInfoResponse['alerts'] = { enabled: resolveAlertsEnabled(), configPath: resolveAlertsConfigPath(), channels: [], rules: [] }
  try {
    alerts = redactDiagnosticErrors(await readAlertsInfo())
  } catch (err) {
    serverLog.warn('[server-info] failed to read alerts', err)
  }

  let gggExchange: ServerInfoResponse['gggExchange'] = null
  try {
    gggExchange = redactDiagnosticErrors(await readGggExchangeStatus(now))
  } catch (err) {
    serverLog.warn('[server-info] failed to read GGG exchange status', err)
  }

  let gggTypes: ExchangeType[] = []
  try {
    const priced = await Promise.all((await resolveRecordedLeagues() ?? []).map(league => readGggPricedTypes(league, now)))
    gggTypes = snapshotTypes.filter(type => priced.length > 0 && priced.every(types => types.includes(type)))
  } catch (err) {
    serverLog.warn('[server-info] failed to read GGG priced categories', err)
  }

  let databaseSize: ServerInfoResponse['databaseSize'] = null
  try {
    databaseSize = await readDatabaseSize()
  } catch (err) {
    serverLog.warn('[server-info] failed to read database size', err)
  }

  const info: ServerInfoResponse = {
    version: String(config.public.appVersion ?? ''),
    provider: resolveExchangeProviderName(config.exchangeProvider),
    contact: resolveContactStatus(),
    database: resolveDatabaseDialect(),
    databaseSize,
    demoEnabled: resolveDemoEnabled(),
    tradeEnabled,
    snapshots: {
      intervalMinutes: snapshotIntervalMinutes,
      retentionDays: resolveSnapshotRetentionDays(),
      leagues: snapshotLeagues,
      types: snapshotTypes,
      typesConfig: parseSnapshotList(config.snapshot.types, ['Currency']),
      budget: buildSnapshotBudget({ leagues: snapshotLeagues, types: snapshotTypes, intervalMinutes: snapshotIntervalMinutes, gggTypes })
    },
    trackedItems: {
      intervalMinutes: tradeIntervalMinutes,
      configPath: trackedConfigPath,
      items: trackedItems
    },
    diagnostics,
    alerts,
    gggExchange,
    nextRuns: {
      exchange: nextIntervalStart(now, snapshotIntervalMinutes),
      trade: tradeEnabled ? nextIntervalStart(now, tradeIntervalMinutes) : null
    },
    serverTime: now
  }
  return (await readAuthSessionInfo(event)).role === 'admin' ? info : hideConfigFolders(info)
})
