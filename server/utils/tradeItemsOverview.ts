import type { ExchangeItem, ExchangeLine, ExchangeOverviewResponse, TrackedItemProfile } from '~~/shared/types/poe'
import { loadTrackedItemsConfig } from '~~/server/utils/tradeConfig'
import { readTrackedItemQuotes } from '~~/server/utils/tradeItemQuotes'
import { buildTradeSearchUrl } from '~~/server/utils/tradeApi'
import { readTradeCurrencyContext } from '~~/server/utils/tradeRates'

export const TRACKED_ITEM_CATEGORY = 'Tracked Item'

export function trackedItemDisplayName(profile: TrackedItemProfile): string {
  return profile.label
    ?? (profile.name && profile.baseType
      ? `${profile.name} (${profile.baseType})`
      : (profile.name ?? profile.baseType ?? profile.id))
}

export async function buildTrackedItemsOverview(league: string): Promise<ExchangeOverviewResponse> {
  const [{ items: profiles }, quotes, currencyContext] = await Promise.all([
    loadTrackedItemsConfig(),
    readTrackedItemQuotes(league),
    readTradeCurrencyContext(league)
  ])
  const lines: ExchangeLine[] = []
  for (const profile of profiles) {
    const quote = quotes.get(profile.id)
    if (!quote || !Number.isFinite(quote.price) || quote.price <= 0) continue
    const displayName = trackedItemDisplayName(profile)
    lines.push({
      id: profile.id,
      primaryValue: quote.price,
      name: displayName,
      image: quote.icon,
      baseType: profile.baseType,
      category: TRACKED_ITEM_CATEGORY,
      listingCount: quote.listingCount ?? quote.totalMatches ?? undefined,
      tradeUrl: buildTradeSearchUrl(league, profile)
    })
  }
  const items: ExchangeItem[] = lines.map(line => ({
    id: line.id,
    name: line.name ?? line.id,
    image: line.image,
    category: line.category
  }))
  return {
    core: currencyContext.core,
    lines,
    items
  }
}
