import type { ExchangeType } from '~~/shared/types/poe'
import { DEFAULT_CURRENCY_IDS, DEFAULT_TARGET_ID, EXCHANGE_TYPES } from '~~/shared/types/constants'

export type RangeMode = '24h' | '3d' | '7d' | '30d' | '90d' | 'all'

const SETTINGS_KEY = 'poe2-dashboard:settings:v1'

interface DashboardSettings {
  league: string
  type: ExchangeType
  targetId: string
  selectedIds: string[]
  range: RangeMode
  logScale: boolean
  showExtreme: boolean
  invertRate: boolean
  statCurrencyIds: string[]
}

const DEFAULT_SETTINGS: DashboardSettings = {
  league: '',
  type: 'Currency',
  targetId: DEFAULT_TARGET_ID,
  selectedIds: [...DEFAULT_CURRENCY_IDS],
  range: '7d',
  logScale: false,
  showExtreme: true,
  invertRate: false,
  statCurrencyIds: ['divine', 'exalted', 'chaos']
}

function isRangeMode(value: unknown): value is RangeMode {
  return value === '24h' || value === '3d' || value === '7d' || value === '30d' || value === '90d' || value === 'all'
}

function isExchangeType(value: unknown): value is ExchangeType {
  return typeof value === 'string' && (EXCHANGE_TYPES as string[]).includes(value)
}

function loadSettings(): Partial<DashboardSettings> {
  if (!import.meta.client) return {}
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return {}
    const s = JSON.parse(raw) as Partial<Record<string, unknown>>
    const out: Partial<DashboardSettings> = {}
    if (typeof s.league === 'string') out.league = s.league
    if (isExchangeType(s.type)) out.type = s.type
    if (typeof s.targetId === 'string' && s.targetId) out.targetId = s.targetId
    if (Array.isArray(s.selectedIds)) {
      out.selectedIds = s.selectedIds.filter((x): x is string => typeof x === 'string')
    }
    if (isRangeMode(s.range)) out.range = s.range
    if (typeof s.logScale === 'boolean') out.logScale = s.logScale
    if (typeof s.showExtreme === 'boolean') out.showExtreme = s.showExtreme
    if (typeof s.invertRate === 'boolean') out.invertRate = s.invertRate
    if (Array.isArray(s.statCurrencyIds)) {
      out.statCurrencyIds = s.statCurrencyIds.filter((x): x is string => typeof x === 'string')
    }
    return out
  } catch {
    return {}
  }
}

export function useDashboardSettings() {
  const league = ref<string>(DEFAULT_SETTINGS.league)
  const type = ref<ExchangeType>(DEFAULT_SETTINGS.type)
  const targetId = ref<string>(DEFAULT_SETTINGS.targetId)
  const selectedIds = ref<string[]>([...DEFAULT_SETTINGS.selectedIds])
  const range = ref<RangeMode>(DEFAULT_SETTINGS.range)
  const logScale = ref(DEFAULT_SETTINGS.logScale)
  const showExtreme = ref(DEFAULT_SETTINGS.showExtreme)
  const invertRate = ref(DEFAULT_SETTINGS.invertRate)
  const statCurrencyIds = ref<string[]>([...DEFAULT_SETTINGS.statCurrencyIds])
  const settingsLoaded = ref(import.meta.server)

  function saveSettings() {
    if (!import.meta.client) return
    try {
      const payload: DashboardSettings = {
        league: league.value,
        type: type.value,
        targetId: targetId.value,
        selectedIds: selectedIds.value,
        range: range.value,
        logScale: logScale.value,
        showExtreme: showExtreme.value,
        invertRate: invertRate.value,
        statCurrencyIds: statCurrencyIds.value
      }
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(payload))
    } catch {
      // ignore storage errors (private mode/quota)
    }
  }

  onMounted(() => {
    const saved = loadSettings()
    if (saved.league !== undefined) league.value = saved.league
    if (saved.type !== undefined) type.value = saved.type
    if (saved.targetId !== undefined) targetId.value = saved.targetId
    if (saved.selectedIds !== undefined) selectedIds.value = saved.selectedIds
    if (saved.range !== undefined) range.value = saved.range
    if (saved.logScale !== undefined) logScale.value = saved.logScale
    if (saved.showExtreme !== undefined) showExtreme.value = saved.showExtreme
    if (saved.invertRate !== undefined) invertRate.value = saved.invertRate
    if (saved.statCurrencyIds !== undefined) statCurrencyIds.value = saved.statCurrencyIds
    settingsLoaded.value = true
    saveSettings()
  })

  watch([league, type, targetId, selectedIds, range, logScale, showExtreme, invertRate, statCurrencyIds], () => {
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
    showExtreme,
    invertRate,
    statCurrencyIds,
    settingsLoaded
  }
}
