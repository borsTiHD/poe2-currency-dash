import type { ExchangeType, SnapshotBudget } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, MARKET_EXCHANGE_TYPES, TRACKED_ITEMS_TYPE, UNIQUE_ITEM_TYPES } from '~~/shared/types/constants'
import { resolveUpstreamLimits } from '~~/server/utils/limits'
import { serverLog } from '~~/server/utils/serverLog'

const PRESET_PREFIX = 'preset:'

/** Named category sets for POE2_SNAPSHOT_TYPES, usable alongside single categories (`preset:market,Breach`). */
export const SNAPSHOT_TYPE_PRESETS: Record<string, ExchangeType[]> = {
  'basic': ['Currency'],
  'market': ['Currency', 'Fragments', 'Runes', 'Essences', 'SoulCores'],
  'all-market': [...MARKET_EXCHANGE_TYPES],
  'uniques': [...UNIQUE_ITEM_TYPES],
  'all': [...MARKET_EXCHANGE_TYPES, ...UNIQUE_ITEM_TYPES]
}

const warned = new Set<string>()

function warnOnce(message: string) {
  if (warned.has(message)) return
  warned.add(message)
  serverLog.warn(message)
}

export function parseSnapshotList(value: unknown, fallback: string[] = []): string[] {
  if (Array.isArray(value)) return value.map(String).map(s => s.trim()).filter(Boolean)
  if (typeof value === 'string') {
    const parts = value.split(',').map(s => s.trim()).filter(Boolean)
    return parts.length ? parts : fallback
  }
  return fallback
}

/** Expands presets, drops unknown entries (one warning each) and `TrackedItems` (own scheduler); empty -> Currency. */
export function expandSnapshotTypes(values: string[]): ExchangeType[] {
  const allowed = new Set<string>(EXCHANGE_TYPES)
  const out: ExchangeType[] = []
  const add = (type: ExchangeType) => {
    if (type !== TRACKED_ITEMS_TYPE && !out.includes(type)) out.push(type)
  }
  for (const value of values) {
    if (value.toLowerCase().startsWith(PRESET_PREFIX)) {
      const name = value.slice(PRESET_PREFIX.length).trim().toLowerCase()
      const preset = SNAPSHOT_TYPE_PRESETS[name]
      if (preset) preset.forEach(add)
      else warnOnce(`[snapshot] unknown POE2_SNAPSHOT_TYPES preset "${value}" (available: ${Object.keys(SNAPSHOT_TYPE_PRESETS).map(key => PRESET_PREFIX + key).join(', ')})`)
      continue
    }
    if (allowed.has(value)) {
      add(value as ExchangeType)
      continue
    }
    warnOnce(`[snapshot] ignoring unknown POE2_SNAPSHOT_TYPES entry "${value}"`)
  }
  return out.length ? out : ['Currency']
}

export function resolveSnapshotTypes(): ExchangeType[] {
  return expandSnapshotTypes(parseSnapshotList(useRuntimeConfig().snapshot.types, ['Currency']))
}

/**
 * Upstream cost of one snapshot run: every league × category without GGG prices is one provider request,
 * spaced by POE2_UPSTREAM_MIN_INTERVAL_MS on the same host. Without configured leagues
 * the scheduler uses one (the current league).
 */
export function buildSnapshotBudget(options: { leagues: string[], types: ExchangeType[], intervalMinutes: number, gggTypes?: ExchangeType[] }): SnapshotBudget {
  const limits = resolveUpstreamLimits()
  const leagueCount = options.leagues.length || 1
  const typeCount = options.types.filter(type => !options.gggTypes?.includes(type)).length
  const requestsPerRun = leagueCount * typeCount
  const estimatedRunMs = Math.max(0, requestsPerRun - 1) * limits.minIntervalMs
  const intervalMs = options.intervalMinutes * 60_000
  const share = intervalMs > 0 ? estimatedRunMs / intervalMs : 0
  return {
    leagueCount,
    leaguesAutomatic: options.leagues.length === 0,
    typeCount,
    gggTypeCount: options.types.length - typeCount,
    requestsPerRun,
    requestsPerHour: Math.round(requestsPerRun * 60 / Math.max(1, options.intervalMinutes) * 10) / 10,
    minIntervalMs: limits.minIntervalMs,
    estimatedRunMs,
    intervalMs,
    status: share > 1 ? 'exceeds' : share > 0.5 ? 'tight' : 'ok',
    interactive: {
      requestLimit: limits.interactiveRequestLimit,
      windowMinutes: limits.interactiveWindowMs / 60_000,
      maxWaitSeconds: limits.interactiveMaxWaitMs / 1000
    }
  }
}
