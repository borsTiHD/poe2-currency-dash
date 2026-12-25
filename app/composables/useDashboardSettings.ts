import type { ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES, isChangeRangeMode, isRangeMode, type ChangeRangeMode, type RangeMode } from '~~/shared/types/constants'
import { isChartIntervalSetting, type ChartIntervalSetting } from '~/utils/chartInterval'
import { TYPICAL_CURRENCY_ID_SET, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { normalizeTargetAmount } from '~/utils/rates'
import { DEFAULT_DASHBOARD_CARDS, DEFAULT_DASHBOARD_ITEMS, parseDashboardItems, type DashboardItem } from '~/utils/dashboardItems'

export type { ChangeRangeMode, RangeMode }

const SETTINGS_KEY = 'poe2-dashboard:settings:v1'
const DEFAULT_STAT_CURRENCY_IDS = ['divine', 'exalted', 'chaos']

type ExchangeTypeMap<T> = Partial<Record<ExchangeType, T>>

export interface DashboardSettings {
  league: string
  type: ExchangeType
  /** Dashboard only: free selection over all categories (`allSelection`, `allCards`) instead of `type`. */
  allCategories: boolean
  allSelection: DashboardItem[]
  allCards: DashboardItem[]
  range: ChangeRangeMode
  logScale: boolean
  percentView: boolean
  invertRate: boolean
  chartInterval: ChartIntervalSetting
  typicalTargetId: TypicalCurrencyId
  targetAmount: number
  targetIdByType: ExchangeTypeMap<string>
  selectedIdsByType: ExchangeTypeMap<string[]>
  statCurrencyIdsByType: ExchangeTypeMap<string[]>
}

const DEFAULT_TYPICAL_TARGET_ID: TypicalCurrencyId = isTypicalCurrencyId(DEFAULT_TARGET_ID) ? DEFAULT_TARGET_ID : 'exalted'
const DEFAULT_SELECTED_IDS: ExchangeTypeMap<string[]> = { Currency: [...DEFAULT_CURRENCY_IDS] }
const DEFAULT_STAT_IDS: ExchangeTypeMap<string[]> = { Currency: [...DEFAULT_STAT_CURRENCY_IDS] }

function isExchangeType(value: string): value is ExchangeType {
  return (EXCHANGE_TYPES as string[]).includes(value)
}

export function isTypicalCurrencyId(value: unknown): value is TypicalCurrencyId {
  return typeof value === 'string' && TYPICAL_CURRENCY_ID_SET.has(value)
}

export interface TargetPreference {
  typicalTargetId: TypicalCurrencyId
  targetIdByType: ExchangeTypeMap<string>
}

export function resolvePreferredTargetId(preference: TargetPreference, type: ExchangeType): string {
  return preference.targetIdByType[type] || preference.typicalTargetId
}

export function applyTargetSelection(preference: TargetPreference, type: ExchangeType, id: string): TargetPreference {
  if (!id) return preference
  if (isTypicalCurrencyId(id)) {
    const targetIdByType: ExchangeTypeMap<string> = {}
    for (const [key, value] of Object.entries(preference.targetIdByType) as Array<[ExchangeType, string]>) {
      if (key !== type && value && !isTypicalCurrencyId(value)) targetIdByType[key] = value
    }
    return { typicalTargetId: id, targetIdByType }
  }
  return { ...preference, targetIdByType: { ...preference.targetIdByType, [type]: id } }
}

export function clearTargetOverride(preference: TargetPreference, type: ExchangeType): TargetPreference {
  if (!(type in preference.targetIdByType)) return preference
  const targetIdByType = Object.fromEntries(
    Object.entries(preference.targetIdByType).filter(([key]) => key !== type)
  ) as ExchangeTypeMap<string>
  return { ...preference, targetIdByType }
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
    if (typeof s.allCategories === 'boolean') out.allCategories = s.allCategories
    const allSelection = parseDashboardItems(s.allSelection)
    if (allSelection) out.allSelection = allSelection
    const allCards = parseDashboardItems(s.allCards)
    if (allCards) out.allCards = allCards
    if (isChangeRangeMode(s.range)) out.range = s.range
    if (typeof s.logScale === 'boolean') out.logScale = s.logScale
    if (typeof s.percentView === 'boolean') out.percentView = s.percentView
    if (typeof s.invertRate === 'boolean') out.invertRate = s.invertRate
    if (isChartIntervalSetting(s.chartInterval)) out.chartInterval = s.chartInterval
    if (isTypicalCurrencyId(s.typicalTargetId)) out.typicalTargetId = s.typicalTargetId
    const targetAmount = normalizeTargetAmount(s.targetAmount)
    if (targetAmount !== null) out.targetAmount = targetAmount

    const targetMap = parseTargetMap(s.targetIdByType)
    if (targetMap) out.targetIdByType = targetMap

    const selectedMap = parseIdListMap(s.selectedIdsByType)
    if (selectedMap) out.selectedIdsByType = selectedMap

    const statMap = parseIdListMap(s.statCurrencyIdsByType)
    if (statMap) out.statCurrencyIdsByType = statMap

    return out
  } catch {
    return {}
  }
}

/** Stored settings for places outside the pages; `useDashboardSettings` keeps its own copy and would write it back. */
export function loadDashboardSettings(): Partial<DashboardSettings> {
  if (!import.meta.client) return {}
  try {
    return parseDashboardSettings(localStorage.getItem(SETTINGS_KEY))
  } catch {
    return {}
  }
}

export function loadTargetPreference(): TargetPreference {
  const saved = loadDashboardSettings()
  return {
    typicalTargetId: saved.typicalTargetId ?? DEFAULT_TYPICAL_TARGET_ID,
    targetIdByType: saved.targetIdByType ?? {}
  }
}

export function loadTargetAmount(): number {
  return loadDashboardSettings().targetAmount ?? 1
}

function mergeStoredSettings(patch: Record<string, unknown>) {
  if (!import.meta.client) return
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    let stored: Record<string, unknown> = {}
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : {}
      if (isRecord(parsed)) stored = parsed
    } catch {
      stored = {}
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...stored, ...patch }))
  } catch {
    // ignore storage errors (private mode/quota)
  }
}

export function saveTargetSelection(type: ExchangeType, id: string) {
  if (!import.meta.client) return
  mergeStoredSettings({ ...applyTargetSelection(loadTargetPreference(), type, id) })
}

export function saveTargetAmount(amount: number) {
  const normalized = normalizeTargetAmount(amount)
  if (normalized === null) return
  mergeStoredSettings({ targetAmount: normalized })
}

/** Chart range for pages with a price chart: short change ranges (`1h`, `6h`) of the shared setting show as `24h`. */
export function chartRangeOf(range: ChangeRangeMode): RangeMode {
  return isRangeMode(range) ? range : '24h'
}

export function useDashboardSettings(options?: { leagueOverride?: string }) {
  const league = ref<string>(options?.leagueOverride || '')
  const type = ref<ExchangeType>('Currency')
  const allCategories = ref(true)
  const allSelection = ref<DashboardItem[]>([...DEFAULT_DASHBOARD_ITEMS])
  const allCards = ref<DashboardItem[]>([...DEFAULT_DASHBOARD_CARDS])
  const range = ref<ChangeRangeMode>('7d')
  const logScale = ref(false)
  const percentView = ref(false)
  const invertRate = ref(false)
  const chartInterval = ref<ChartIntervalSetting>('auto')
  const typicalTargetId = ref<TypicalCurrencyId>(DEFAULT_TYPICAL_TARGET_ID)
  const targetAmount = ref(1)
  const targetIdByType = ref<ExchangeTypeMap<string>>({})
  const selectedIdsByType = ref<ExchangeTypeMap<string[]>>({ Currency: [...DEFAULT_CURRENCY_IDS] })
  const statCurrencyIdsByType = ref<ExchangeTypeMap<string[]>>({ Currency: [...DEFAULT_STAT_CURRENCY_IDS] })
  /** False on the server and during hydration, so both render the same state; stored settings apply after mounting. */
  const settingsLoaded = ref(false)

  const targetPreference = computed<TargetPreference>(() => ({
    typicalTargetId: typicalTargetId.value,
    targetIdByType: targetIdByType.value
  }))

  function setTargetPreference(next: TargetPreference) {
    typicalTargetId.value = next.typicalTargetId
    targetIdByType.value = next.targetIdByType
  }

  const targetId = computed<string>({
    get: () => resolvePreferredTargetId(targetPreference.value, type.value),
    set: (value) => {
      setTargetPreference(applyTargetSelection(targetPreference.value, type.value, value))
    }
  })

  function setCategoryTargetFallback(value: string) {
    targetIdByType.value = { ...targetIdByType.value, [type.value]: value }
  }

  function clearCategoryTarget() {
    setTargetPreference(clearTargetOverride(targetPreference.value, type.value))
  }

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
        allCategories: allCategories.value,
        allSelection: allSelection.value,
        allCards: allCards.value,
        range: range.value,
        logScale: logScale.value,
        percentView: percentView.value,
        invertRate: invertRate.value,
        chartInterval: chartInterval.value,
        typicalTargetId: typicalTargetId.value,
        targetAmount: normalizeTargetAmount(targetAmount.value) ?? 1,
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
    const saved = loadDashboardSettings()
    if (options?.leagueOverride) league.value = options.leagueOverride
    else if (saved.league !== undefined) league.value = saved.league
    if (saved.type !== undefined) type.value = saved.type
    // New visitors start with all categories, settings from before this option keep their category.
    allCategories.value = saved.allCategories ?? saved.type === undefined
    if (saved.allSelection !== undefined) allSelection.value = saved.allSelection
    if (saved.allCards !== undefined) allCards.value = saved.allCards
    if (saved.range !== undefined) range.value = saved.range
    if (saved.logScale !== undefined) logScale.value = saved.logScale
    if (saved.percentView !== undefined) percentView.value = saved.percentView
    if (saved.invertRate !== undefined) invertRate.value = saved.invertRate
    if (saved.chartInterval !== undefined) chartInterval.value = saved.chartInterval
    if (saved.typicalTargetId !== undefined) typicalTargetId.value = saved.typicalTargetId
    if (saved.targetAmount !== undefined) targetAmount.value = saved.targetAmount
    if (saved.targetIdByType !== undefined) targetIdByType.value = { ...saved.targetIdByType }
    if (saved.selectedIdsByType !== undefined) {
      selectedIdsByType.value = { ...DEFAULT_SELECTED_IDS, ...saved.selectedIdsByType }
    }
    if (saved.statCurrencyIdsByType !== undefined) {
      statCurrencyIdsByType.value = { ...DEFAULT_STAT_IDS, ...saved.statCurrencyIdsByType }
    }
    settingsLoaded.value = true
    saveSettings()
  })

  watch([league, type, allCategories, allSelection, allCards, range, logScale, percentView, invertRate, chartInterval, typicalTargetId, targetAmount, targetIdByType, selectedIdsByType, statCurrencyIdsByType], () => {
    if (!settingsLoaded.value) return
    saveSettings()
  }, { deep: true })

  return {
    league,
    type,
    allCategories,
    allSelection,
    allCards,
    targetId,
    selectedIds,
    range,
    logScale,
    percentView,
    invertRate,
    chartInterval,
    statCurrencyIds,
    settingsLoaded,
    typicalTargetId,
    targetAmount,
    targetIdByType,
    setCategoryTargetFallback,
    clearCategoryTarget,
    selectedIdsByType,
    statCurrencyIdsByType
  }
}
