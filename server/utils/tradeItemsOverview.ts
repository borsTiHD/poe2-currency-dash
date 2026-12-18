import type { ExchangeItem, ExchangeLine, ExchangeOverviewResponse, Sparkline } from '~~/shared/types/poe'
import { SNAPSHOT_DAY_MS, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { loadTrackedItemsConfig } from '~~/server/utils/tradeConfig'
import { readTrackedItemQuotes } from '~~/server/utils/tradeItemQuotes'
import { buildTradeSearchUrl } from '~~/server/utils/tradeApi'
import { readTradeCurrencyContext } from '~~/server/utils/tradeRates'
import { readSnapshots } from '~~/server/utils/snapshotStore'

function buildSparkline(history: Array<{ rates: Record<string, number> }>, profileId: string, currentPrice: number): Sparkline {
  const values: number[] = []
  for (const snap of history) {
    const value = snap.rates[profileId]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) values.push(value)
  }
  if (values.length < 2) return { totalChange: 0, data: [0, 0] }
  const first = values[0]!
  const data = values.map(value => Number((((value / first) - 1) * 100).toFixed(4)))
  const totalChange = Number((((currentPrice / first) - 1) * 100).toFixed(4))
  return { totalChange, data }
}

export async function buildTrackedItemsOverview(league: string): Promise<ExchangeOverviewResponse> {
  const [{ items: profiles }, quotes, currencyContext] = await Promise.all([
    loadTrackedItemsConfig(),
    readTrackedItemQuotes(league),
    readTradeCurrencyContext(league)
  ])
  const history = await readSnapshots(league, TRACKED_ITEMS_TYPE, Date.now() - 7 * SNAPSHOT_DAY_MS)
  const lines: ExchangeLine[] = []
  for (const profile of profiles) {
    const quote = quotes.get(profile.id)
    if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) continue
    const displayName = profile.label
      ?? (profile.name && profile.baseType
        ? `${profile.name} (${profile.baseType})`
        : (profile.name ?? profile.baseType ?? profile.id))
    lines.push({
      id: profile.id,
      primaryValue: quote.price,
      name: displayName,
      baseType: profile.baseType,
      category: 'Tracked Item',
      listingCount: quote.listingCount ?? quote.totalMatches ?? undefined,
      tradeUrl: buildTradeSearchUrl(league, profile),
      sparkline: buildSparkline(history, profile.id, quote.price)
    })
  }
  const items: ExchangeItem[] = lines.map(line => ({
    id: line.id,
    name: line.name ?? line.id,
    category: line.category
  }))
  return {
    core: currencyContext.core,
    lines,
    items,
    sparklineWindowHours: 168
  }
}
