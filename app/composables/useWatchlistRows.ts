import { pricesAsOf } from '~/utils/priceSource'
import type { ExchangeApiResponse, ExchangeType, MoversApiResponse } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE, type ChangeRangeMode } from '~~/shared/types/constants'
import { buildDemoMoversResponse, demoBaseFromExchange } from '~~/shared/utils/demoHistory'
import { useExchanges, useMoversMany } from '~/composables/usePoeApi'
import { useDemoMode } from '~/composables/useDemoMode'
import { useAppFeatures } from '~/composables/useAppFeatures'
import {
  buildWatchlistRows,
  watchlistTypes,
  type WatchlistCategoryState,
  type WatchlistEntry
} from '~/utils/watchlist'

/** Exchange/movers queries and cross-category rows for a list of `{ type, id }` entries (watchlist page, mini view). */
export function useWatchlistRows(options: {
  entries: Ref<WatchlistEntry[]>
  league: Ref<string>
  range: Ref<ChangeRangeMode>
  targetId: Ref<string>
  invert: Ref<boolean>
  refetchIntervalMs?: Ref<number | false>
}) {
  const { league, range } = options
  const { demoMode, demoSeed } = useDemoMode()
  const { tradeEnabled } = useAppFeatures()
  const recording = useRecording()
  const isExternal = (type: ExchangeType) => recording.isExternalRange(range.value, league.value, type)

  const entries = computed(() => options.entries.value
    .filter(entry => entry.type !== TRACKED_ITEMS_TYPE || tradeEnabled.value))
  const types = computed(() => watchlistTypes(entries.value))
  const snapshotTypes = computed(() => demoMode.value
    ? []
    : types.value.filter(type => !isExternal(type)))

  // The 7 day trends of other categories need the currency trends, also when no currency is listed.
  const exchangeTypes = computed<ExchangeType[]>(() =>
    !types.value.includes('Currency') && types.value.some(type => isExternal(type))
      ? [...types.value, 'Currency']
      : types.value)
  const exchangeResults = useExchanges(league, exchangeTypes, options.refetchIntervalMs)
  const moversResults = useMoversMany(league, snapshotTypes, range, options.refetchIntervalMs)

  const currency = computed(() => {
    const data = exchangeResults.value[exchangeTypes.value.indexOf('Currency')]?.data as ExchangeApiResponse | undefined
    return data && data.league === league.value && data.type === 'Currency' ? data : undefined
  })

  const categories = computed(() => {
    const out: Partial<Record<ExchangeType, WatchlistCategoryState>> = {}
    types.value.forEach((type, index) => {
      const result = exchangeResults.value[index]
      const data = result?.data as ExchangeApiResponse | undefined
      const exchange = data && data.league === league.value && data.type === type ? data : undefined
      out[type] = {
        exchange,
        movers: moversFor(type, exchange),
        external: isExternal(type),
        loading: Boolean(result?.isLoading) || !league.value,
        error: Boolean(result?.isError)
      }
    })
    return out
  })

  function moversFor(type: ExchangeType, exchange: ExchangeApiResponse | undefined): MoversApiResponse | undefined {
    if (isExternal(type)) return undefined
    if (demoMode.value) {
      if (!exchange) return undefined
      return buildDemoMoversResponse({
        league: league.value,
        type,
        range: range.value,
        base: demoBaseFromExchange(exchange),
        seed: demoSeed.value || 1
      })
    }
    const index = snapshotTypes.value.indexOf(type)
    const data = index >= 0 ? moversResults.value[index]?.data as MoversApiResponse | undefined : undefined
    return data && data.league === league.value && data.type === type && data.range === range.value ? data : undefined
  }

  const rows = computed(() => buildWatchlistRows(
    entries.value,
    categories.value,
    { targetId: options.targetId.value, invert: options.invert.value, currency: currency.value }
  ))

  /** Oldest prices of the loaded categories (the least fresh price shown). */
  const fetchedAt = computed(() => {
    const times = Object.values(categories.value)
      .map(state => state?.exchange ? pricesAsOf(state.exchange) : undefined)
      .filter((value): value is number => typeof value === 'number' && value > 0)
    return times.length ? Math.min(...times) : null
  })

  return { entries, types, categories, rows, fetchedAt }
}
