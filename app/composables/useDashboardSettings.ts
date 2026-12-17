import type { ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES } from '~~/shared/types/constants'

export type RangeMode = '24h' | '3d' | '7d' | '30d' | '90d' | 'all'

const SETTINGS_KEY = 'poe2-dashboard:settings:v1'
const DEFAULT_STAT_CURRENCY_IDS = ['divine', 'exalted', 'chaos']

type ExchangeTypeMap<T> = Partial<Record<ExchangeType, T>>

export interface DashboardSettings {
  league: string
  type: ExchangeType
  range: RangeMode
  logScale: boolean
  invertRate: boolean
  targetIdByType: ExchangeTypeMap<string>
  selectedIdsByType: ExchangeTypeMap<string[]>
  statCurrencyIdsByType: ExchangeTypeMap<string[]>
}

const DEFAULT_TARGET_IDS: ExchangeTypeMap<string> = { Currency: DEFAULT_TARGET_ID }
const DEFAULT_SELECTED_IDS: ExchangeTypeMap<string[]> = { Currency: [...DEFAULT_CURRENCY_IDS] }
const DEFAULT_STAT_IDS: ExchangeTypeMap<string[]> = { Currency: [...DEFAULT_STAT_CURRENCY_IDS] }

function isRangeMode(value: unknown): value is RangeMode {
  return value === '24h' || value === '3d' || value === '7d' || value === '30d' || value === '90d' || value === 'all'
}

function isExchangeType(value: string): value is ExchangeType {
  return (EXCHANGE_TYPES as string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseTargetMap(value: unknown): ExchangeTypeMap<string> | undefined {
  if (!isRecord(value)) return undefined
  const out: ExchangeTypeMap<string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (isExchangeType(key) && typeof entry === 'string' && entry) out[key] = entry
  }
  return out
}

function parseIdListMap(value: unknown): ExchangeTypeMap<string[]> | undefined {
  if (!isRecord(value)) return undefined
  const out: ExchangeTypeMap<string[]> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!isExchangeType(key) || !Array.isArray(entry)) continue
    out[key] = entry.filter((item): item is string => typeof item === 'string')
  }
  return out
}

export function parseDashboardSettings(raw: string | null): Partial<DashboardSettings> {
  if (!raw) return {}
  try {
    const s = JSON.parse(raw) as Record<string, unknown>
    const out: Partial<DashboardSettings> = {}
    if (typeof s.league === 'string') out.league = s.league
    if (typeof s.type === 'string' && isExchangeType(s.type)) out.type = s.type
    if (isRangeMode(s.range)) out.range = s.range
    if (typeof s.logScale === 'boolean') out.logScale = s.logScale
    if (typeof s.invertRate === 'boolean') out.invertRate = s.invertRate

    const targetMap = parseTargetMap(s.targetIdByType)
    if (targetMap) out.targetIdByType = targetMap
    else if (typeof s.targetId === 'string' && s.targetId) out.targetIdByType = { Currency: s.targetId }

    const selectedMap = parseIdListMap(s.selectedIdsByType)
    if (selectedMap) out.selectedIdsByType = selectedMap
    else if (Array.isArray(s.selectedIds)) {
      out.selectedIdsByType = {
        Currency: s.selectedIds.filter((item): item is string => typeof item === 'string')
      }
    }

    const statMap = parseIdListMap(s.statCurrencyIdsByType)
    if (statMap) out.statCurrencyIdsByType = statMap
    else if (Array.isArray(s.statCurrencyIds)) {
      out.statCurrencyIdsByType = {
        Currency: s.statCurrencyIds.filter((item): item is string => typeof item === 'string')
      }
    }

    return out
  } catch {
    return {}
  }
}

function loadSettings(): Partial<DashboardSettings> {
  if (!import.meta.client) return {}
  try {
    return parseDashboardSettings(localStorage.getItem(SETTINGS_KEY))
  } catch {
    return {}
  }
}

export function useDashboardSettings(options?: { leagueOverride?: string }) {
  const league = ref<string>(options?.leagueOverride || '')
  const type = ref<ExchangeType>('Currency')
  const range = ref<RangeMode>('7d')
  const logScale = ref(false)
  const invertRate = ref(false)
  const targetIdByType = ref<ExchangeTypeMap<string>>({ ...DEFAULT_TARGET_IDS })
  const selectedIdsByType = ref<ExchangeTypeMap<string[]>>({ Currency: [...DEFAULT_CURRENCY_IDS] })
  const statCurrencyIdsByType = ref<ExchangeTypeMap<string[]>>({ Currency: [...DEFAULT_STAT_CURRENCY_IDS] })
  const settingsLoaded = ref(import.meta.server)

  const targetId = computed<string>({
    get: () => targetIdByType.value[type.value] ?? '',
    set: (value) => {
      targetIdByType.value = { ...targetIdByType.value, [type.value]: value }
    }
  })

  const selectedIds = computed<string[]>({
    get: () => selectedIdsByType.value[type.value] ?? [],
    set: (value) => {
      selectedIdsByType.value = { ...selectedIdsByType.value, [type.value]: [...value] }
    }
  })

  const statCurrencyIds = computed<string[]>({
    get: () => statCurrencyIdsByType.value[type.value] ?? [],
    set: (value) => {
      statCurrencyIdsByType.value = { ...statCurrencyIdsByType.value, [type.value]: [...value] }
    }
  })

  function saveSettings() {
    if (!import.meta.client) return
    try {
      const payload: DashboardSettings = {
        league: league.value,
        type: type.value,
        range: range.value,
        logScale: logScale.value,
        invertRate: invertRate.value,
        targetIdByType: targetIdByType.value,
        selectedIdsByType: selectedIdsByType.value,
        statCurrencyIdsByType: statCurrencyIdsByType.value
      }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload))
    } catch {
      // ignore storage errors (private mode/quota)
    }
  }

  onMounted(() => {
    const saved = loadSettings()
    if (options?.leagueOverride) league.value = options.leagueOverride
    else if (saved.league !== undefined) league.value = saved.league
    if (saved.type !== undefined) type.value = saved.type
    if (saved.range !== undefined) range.value = saved.range
    if (saved.logScale !== undefined) logScale.value = saved.logScale
    if (saved.invertRate !== undefined) invertRate.value = saved.invertRate
    if (saved.targetIdByType !== undefined) {
      targetIdByType.value = { ...DEFAULT_TARGET_IDS, ...saved.targetIdByType }
    }
    if (saved.selectedIdsByType !== undefined) {
      selectedIdsByType.value = { ...DEFAULT_SELECTED_IDS, ...saved.selectedIdsByType }
    }
    if (saved.statCurrencyIdsByType !== undefined) {
      statCurrencyIdsByType.value = { ...DEFAULT_STAT_IDS, ...saved.statCurrencyIdsByType }
    }
    settingsLoaded.value = true
    saveSettings()
  })

  watch([league, type, range, logScale, invertRate, targetIdByType, selectedIdsByType, statCurrencyIdsByType], () => {
    if (!settingsLoaded.value) return
    saveSettings()
  }, { deep: true })

  return {
    league,
    type,
    targetId,
    selectedIds,
    range,
    logScale,
    invertRate,
    statCurrencyIds,
    settingsLoaded,
    targetIdByType,
    selectedIdsByType,
    statCurrencyIdsByType
  }
}
