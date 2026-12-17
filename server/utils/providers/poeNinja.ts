import type { ExchangeCore, ExchangeItem, ExchangeLine, ExchangeOverviewResponse, ExchangeType, PoeLeague, Sparkline } from '~~/shared/types/poe'
import { isUniqueItemType } from '~~/shared/types/constants'
import { fetchUpstreamJson } from '~~/server/utils/upstreamFetch'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'
import type { ExchangeProvider } from '~~/server/utils/providers/types'

const BASE = 'https://poe.ninja/poe2/api/economy'
const SPARKLINE_WINDOW_HOURS = 168

interface PoeNinjaCore {
  items?: ExchangeItem[]
  rates?: Record<string, number>
  primary?: string
  secondary?: string
}

interface PoeNinjaStashLine {
  id?: number | string
  itemId?: string
  detailsId?: string
  name?: string
  baseType?: string
  variant?: string
  category?: string
  primaryValue?: number
  listingCount?: number
  corrupted?: boolean
  levelRequired?: number
  icon?: string
  sparkLine?: {
    totalChange?: number
    data?: Array<number | null>
  }
}

interface PoeNinjaStashResponse {
  core?: PoeNinjaCore
  lines?: PoeNinjaStashLine[]
}

interface PoeNinjaExchangeResponse {
  core?: PoeNinjaCore
  lines?: ExchangeLine[]
  items?: ExchangeItem[]
}

function normalizeCore(core: PoeNinjaCore | undefined): ExchangeCore {
  return {
    items: core?.items ?? [],
    rates: core?.rates ?? {},
    primary: core?.primary ?? '',
    secondary: core?.secondary
  }
}

function normalizeSparkline(raw: PoeNinjaStashLine['sparkLine']): Sparkline | undefined {
  if (!raw || !Array.isArray(raw.data)) return undefined
  const total = typeof raw.totalChange === 'number' && Number.isFinite(raw.totalChange) ? raw.totalChange : 0
  return {
    totalChange: total,
    data: raw.data.map(value => (typeof value === 'number' && Number.isFinite(value) ? value : null))
  }
}

function toUniqueExchangeLine(raw: PoeNinjaStashLine): ExchangeLine | null {
  const primaryValue = typeof raw.primaryValue === 'number' && Number.isFinite(raw.primaryValue)
    ? raw.primaryValue
    : null
  if (primaryValue === null || primaryValue <= 0) return null
  const id = raw.detailsId || raw.itemId || (raw.id !== undefined ? String(raw.id) : '')
  if (!id) return null
  const name = raw.name || raw.itemId || id
  return {
    id,
    primaryValue,
    name,
    image: raw.icon,
    category: raw.category,
    detailsId: raw.detailsId,
    baseType: raw.baseType,
    variant: raw.variant,
    listingCount: typeof raw.listingCount === 'number' && Number.isFinite(raw.listingCount)
      ? raw.listingCount
      : undefined,
    corrupted: raw.corrupted === true ? true : undefined,
    levelRequired: typeof raw.levelRequired === 'number' && Number.isFinite(raw.levelRequired)
      ? raw.levelRequired
      : undefined,
    sparkline: normalizeSparkline(raw.sparkLine)
  }
}

async function fetchUniqueOverview(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse> {
  const url = `${BASE}/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`
  const data = await fetchUpstreamJson<PoeNinjaStashResponse>(url, { userAgent: resolveAppUserAgent() })
  if (!data) {
    return { core: normalizeCore(undefined), lines: [], items: [], sparklineWindowHours: SPARKLINE_WINDOW_HOURS }
  }
  const lines = (Array.isArray(data.lines) ? data.lines : [])
    .map(toUniqueExchangeLine)
    .filter((line): line is ExchangeLine => line !== null)
  const items: ExchangeItem[] = lines.map(line => ({
    id: line.id,
    name: line.name ?? line.id,
    image: line.image,
    category: line.category,
    detailsId: line.detailsId
  }))
  return {
    core: normalizeCore(data.core),
    lines,
    items,
    sparklineWindowHours: SPARKLINE_WINDOW_HOURS
  }
}

export const poeNinjaProvider: ExchangeProvider = {
  name: 'poe.ninja',

  async fetchLeagues(): Promise<PoeLeague[]> {
    const data = await fetchUpstreamJson<PoeLeague[]>(`${BASE}/leagues`, { userAgent: resolveAppUserAgent() })
    return Array.isArray(data) ? data.map(l => ({ id: l.id, name: l.name, url: l.url, realm: l.realm })) : []
  },

  async fetchExchange(league: string, type: ExchangeType): Promise<ExchangeOverviewResponse> {
    if (isUniqueItemType(type)) return fetchUniqueOverview(league, type)
    const url = `${BASE}/exchange/current/overview?league=${encodeURIComponent(league)}&type=${encodeURIComponent(type)}`
    const data = await fetchUpstreamJson<PoeNinjaExchangeResponse>(url, { userAgent: resolveAppUserAgent() })
    if (!data) {
      return { core: normalizeCore(undefined), lines: [], items: [], sparklineWindowHours: SPARKLINE_WINDOW_HOURS }
    }
    return {
      core: normalizeCore(data.core),
      lines: Array.isArray(data.lines) ? data.lines : [],
      items: Array.isArray(data.items) ? data.items : [],
      sparklineWindowHours: SPARKLINE_WINDOW_HOURS
    }
  }
}
