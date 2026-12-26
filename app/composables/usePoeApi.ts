import { useQueries, useQuery, useQueryClient, type QueryKey } from '@tanstack/vue-query'
import type { ExchangeApiResponse, ExchangeType, GggDropsResponse, GggItemExchangeResponse, GggArbitrageCurrency, GggArbitrageResponse, GggArbitrageWindow, GggStabilityResponse, GggVolumesResponse, HistoryApiResponse, ItemListResponse, MarketApiResponse, MoversApiResponse, PoeLeague, TrackedItemsResponse } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE, type ChangeRangeMode, type RangeMode } from '~~/shared/types/constants'
import { HISTORY_BASE_RESOLUTION_MINUTES } from '~/utils/chartInterval'
import { TRACKED_ITEM_POLL_MS } from '~/utils/trackedPrices'
import { buildDemoHistoryResponse, buildDemoMoversResponse, demoBaseFromExchange } from '~~/shared/utils/demoHistory'

/**
 * All data fetching goes through our own Nuxt server routes (/api/*).
 * The client NEVER calls poe.ninja directly — this keeps rate limiting and
 * caching centralized server-side (see server/utils/poeNinja.ts and the
 * defineCachedEventHandler options in server/api/*).
 * Demo history is generated entirely in the browser (shared/utils/demoHistory.ts)
 * from the already loaded exchange data, so it never hits the server.
 */

export function useLeagues() {
  return useQuery({
    queryKey: ['leagues'],
    queryFn: () => $fetch<PoeLeague[]>('/api/leagues'),
    staleTime: 60 * 60 * 1000 // leagues rarely change; server caches 6h
  })
}

const HISTORY_IDS_PER_REQUEST = 100
const EXCHANGE_STALE_MS = 5 * 60 * 1000

function fetchExchange(league: string, type: ExchangeType) {
  // Asks the server every time: its cache headers let browsers answer from their own cache, even with old prices.
  return $fetch<ExchangeApiResponse>('/api/exchange', { query: { league, type }, cache: 'no-cache' })
}

function fetchMovers(league: string, type: ExchangeType, range: ChangeRangeMode) {
  return $fetch<MoversApiResponse>('/api/movers', { query: { league, type, range } })
}

export function useExchange(league: Ref<string>, type: Ref<ExchangeType>, enabled?: Ref<boolean>) {
  return useQuery({
    queryKey: computed(() => ['exchange', league.value, type.value]),
    queryFn: () => fetchExchange(league.value, type.value),
    enabled: computed(() => Boolean(league.value) && Boolean(type.value) && (enabled?.value ?? true)),
    staleTime: EXCHANGE_STALE_MS
  })
}

/**
 * `Currency` exchange next to another category, only while its provider sparklines are shown: they follow the
 * currency an item is traded in and need the currency trends to be converted (`resolveLines`). Undefined until loaded.
 */
export function useCurrencyReference(league: Ref<string>, type: Ref<ExchangeType>, external: Ref<boolean>, enabled?: Ref<boolean>) {
  const needed = computed(() => (enabled?.value ?? true) && type.value !== 'Currency' && external.value)
  const query = useExchange(league, ref<ExchangeType>('Currency'), needed)
  return computed(() => needed.value && query.data.value?.league === league.value ? query.data.value : undefined)
}

/** Tracked items with their price requests; keeps asking while `id` is being fetched. */
export function useTrackedItems(id: Ref<string>, enabled: Ref<boolean>) {
  return useQuery({
    queryKey: ['tracked-items'],
    queryFn: () => $fetch<TrackedItemsResponse>('/api/tracked-items'),
    enabled,
    staleTime: 0,
    // An old list would call a new item untracked until the answer is there.
    gcTime: 0,
    refetchInterval: query => query.state.data?.refreshing.includes(id.value) ? TRACKED_ITEM_POLL_MS : false
  })
}

/** Loads everything again that can contain tracked items, after their prices changed on the server. */
export function useReloadTrackedPrices() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({
    predicate: ({ queryKey }) => queryKey.includes(TRACKED_ITEMS_TYPE) || queryKey[0] === 'items' || queryKey[0] === 'market'
  })
}

/** Every item of a league over all recorded categories (`/api/items`, stored catalog only, never upstream). */
export function useItemList(league: Ref<string>, enabled: Ref<boolean>) {
  const query = useQuery({
    queryKey: computed(() => ['items', league.value]),
    queryFn: () => $fetch<ItemListResponse>('/api/items', { query: { league: league.value } }),
    enabled: computed(() => enabled.value && Boolean(league.value)),
    staleTime: EXCHANGE_STALE_MS
  })
  const currentData = computed(() => query.data.value?.league === league.value ? query.data.value : undefined)
  return { ...query, currentData }
}

/** Whole-market snapshot view of a league (`/api/market`, snapshots only, never upstream). */
export function useMarket(league: Ref<string>, range: Ref<ChangeRangeMode>, enabled?: Ref<boolean>) {
  const query = useQuery({
    queryKey: computed(() => ['market', league.value, range.value]),
    queryFn: () => $fetch<MarketApiResponse>('/api/market', { query: { league: league.value, range: range.value } }),
    enabled: computed(() => Boolean(league.value) && (enabled?.value ?? true)),
    staleTime: EXCHANGE_STALE_MS,
    placeholderData: previous => previous
  })
  const currentData = computed(() => {
    const data = query.data.value
    return data && data.league === league.value && data.range === range.value ? data : undefined
  })
  return { ...query, currentData }
}

/** One exchange query per category (same cache keys as `useExchange`). */
export function useExchanges(league: Ref<string>, types: Ref<ExchangeType[]>, refetchIntervalMs?: Ref<number | false>) {
  return useQueries({
    queries: computed(() => types.value.map(type => ({
      queryKey: ['exchange', league.value, type],
      queryFn: () => fetchExchange(league.value, type),
      enabled: Boolean(league.value),
      staleTime: EXCHANGE_STALE_MS,
      refetchInterval: refetchIntervalMs?.value ?? false,
      refetchIntervalInBackground: Boolean(refetchIntervalMs?.value)
    })))
  })
}

/** One exchange query per league + category pair (browser alerts; same cache keys as `useExchange`). */
export function useExchangeSources(sources: Ref<Array<{ league: string, type: ExchangeType }>>, refetchIntervalMs?: Ref<number | false>) {
  return useQueries({
    queries: computed(() => sources.value.map(source => ({
      queryKey: ['exchange', source.league, source.type],
      queryFn: () => fetchExchange(source.league, source.type),
      staleTime: EXCHANGE_STALE_MS,
      refetchInterval: refetchIntervalMs?.value ?? false,
      refetchIntervalInBackground: Boolean(refetchIntervalMs?.value)
    })))
  })
}

/** One `/api/movers` query per category (same cache keys as non-demo `useMovers`). */
export function useMoversMany(league: Ref<string>, types: Ref<ExchangeType[]>, range: Ref<ChangeRangeMode>, refetchIntervalMs?: Ref<number | false>) {
  return useQueries({
    queries: computed(() => types.value.map(type => ({
      queryKey: ['movers', league.value, type, range.value, 'real'],
      queryFn: () => fetchMovers(league.value, type, range.value),
      enabled: Boolean(league.value),
      staleTime: EXCHANGE_STALE_MS,
      refetchInterval: refetchIntervalMs?.value ?? false,
      refetchIntervalInBackground: Boolean(refetchIntervalMs?.value)
    })))
  })
}

/** Loads the history of any number of items; the server answers at most `HISTORY_IDS_PER_REQUEST` per request. */
async function fetchHistory(query: Record<string, string | number>, ids: string[]): Promise<HistoryApiResponse> {
  const chunks = Array.from({ length: Math.ceil(ids.length / HISTORY_IDS_PER_REQUEST) }, (_, index) =>
    ids.slice(index * HISTORY_IDS_PER_REQUEST, (index + 1) * HISTORY_IDS_PER_REQUEST))
  const responses = await Promise.all(chunks.map(chunk => $fetch<HistoryApiResponse>('/api/history', { query: { ...query, ids: chunk.join(',') } })))
  return {
    ...responses[0]!,
    points: Object.assign({}, ...responses.map(response => response.points)),
    volumes: Object.assign({}, ...responses.map(response => response.volumes))
  }
}

/** One `/api/history` query per category for a fixed id list (portfolio value history); demo mode generates locally. */
export function useHistories(options: {
  league: Ref<string>
  types: Ref<ExchangeType[]>
  idsByType: Ref<Partial<Record<ExchangeType, string[]>>>
  target: Ref<string>
  since: Ref<number | null>
  resolutionMinutes: Ref<number>
  demo: Ref<boolean>
  demoSeed: Ref<number>
  demoExchanges: Ref<Partial<Record<ExchangeType, ExchangeApiResponse>>>
}) {
  return useQueries({
    queries: computed(() => options.types.value.map((type) => {
      const ids = [...(options.idsByType.value[type] ?? [])].sort()
      const demo = options.demo.value
      const exchange = options.demoExchanges.value[type]
      return {
        queryKey: [
          'history-many',
          options.league.value,
          type,
          options.target.value,
          ids.join(','),
          options.since.value ?? 'all',
          options.resolutionMinutes.value,
          demo ? `demo:${options.demoSeed.value}:${exchange?.fetchedAt ?? 0}` : 'real'
        ],
        queryFn: () => demo
          ? Promise.resolve(buildDemoHistoryResponse({
              league: options.league.value,
              type,
              target: options.target.value,
              ids,
              base: exchange ? demoBaseFromExchange(exchange) : { rates: {} },
              seed: options.demoSeed.value || 1,
              since: options.since.value
            }))
          : fetchHistory({
              league: options.league.value,
              type,
              target: options.target.value,
              ...(options.since.value ? { since: options.since.value } : {}),
              resolution: String(options.resolutionMinutes.value)
            }, ids),
        enabled: Boolean(options.league.value) && ids.length > 0 && (!demo || Boolean(exchange)),
        staleTime: 5 * 60 * 1000
      }
    }))
  })
}

export function useHistory(options: {
  league: Ref<string>
  type: Ref<ExchangeType>
  target: Ref<string>
  ids: Ref<string[]>
  enabled: Ref<boolean>
  since?: Ref<number | null | undefined>
  metaOnly?: Ref<boolean>
  demo?: Ref<boolean>
  demoSeed?: Ref<number>
  demoExchange?: Ref<ExchangeApiResponse | undefined>
}) {
  const query = useQuery({
    queryKey: computed(() => [
      'history',
      options.league.value,
      options.type.value,
      options.target.value,
      [...options.ids.value].sort().join(','),
      options.metaOnly?.value ? 'meta' : (options.since?.value ?? 'all'),
      options.demo?.value ? 'demo' : 'real',
      options.demo?.value ? `${options.demoSeed?.value ?? 0}:${options.demoExchange?.value?.fetchedAt ?? 0}` : ''
    ]),
    queryFn: () => options.demo?.value
      ? Promise.resolve(buildDemoHistoryResponse({
          league: options.league.value,
          type: options.type.value,
          target: options.target.value,
          ids: options.ids.value,
          base: options.demoExchange?.value ? demoBaseFromExchange(options.demoExchange.value) : { rates: {} },
          seed: options.demoSeed?.value ?? 1,
          since: options.since?.value,
          metaOnly: options.metaOnly?.value
        }))
      : $fetch<HistoryApiResponse>('/api/history', {
          query: {
            league: options.league.value,
            type: options.type.value,
            target: options.target.value,
            ids: options.ids.value.join(','),
            ...(options.since?.value ? { since: options.since.value } : {}),
            ...(options.metaOnly?.value ? { metaOnly: '1' } : { resolution: String(HISTORY_BASE_RESOLUTION_MINUTES) })
          }
        }),
    enabled: computed(() => options.enabled.value
      && Boolean(options.league.value)
      && Boolean(options.target.value)
      && (!options.demo?.value || demoExchangeReady(options))),
    staleTime: 5 * 60 * 1000,
    placeholderData: (previousData, previousQuery) =>
      previousData && sameHistorySource(previousQuery?.queryKey, options) ? previousData : undefined
  })

  const currentData = computed(() => query.isPlaceholderData.value ? undefined : query.data.value)
  const isDataLoading = computed(() => query.isLoading.value || query.isPlaceholderData.value)

  return { ...query, currentData, isDataLoading }
}

export function useMovers(options: {
  league: Ref<string>
  type: Ref<ExchangeType>
  range: Ref<ChangeRangeMode>
  enabled: Ref<boolean>
  demo?: Ref<boolean>
  demoSeed?: Ref<number>
  demoExchange?: Ref<ExchangeApiResponse | undefined>
}) {
  const query = useQuery({
    queryKey: computed(() => [
      'movers',
      options.league.value,
      options.type.value,
      options.range.value,
      options.demo?.value ? `demo:${options.demoSeed?.value ?? 0}:${options.demoExchange?.value?.fetchedAt ?? 0}` : 'real'
    ]),
    queryFn: () => options.demo?.value
      ? Promise.resolve(buildDemoMoversResponse({
          league: options.league.value,
          type: options.type.value,
          range: options.range.value,
          base: options.demoExchange?.value ? demoBaseFromExchange(options.demoExchange.value) : { rates: {} },
          seed: options.demoSeed?.value ?? 1
        }))
      : fetchMovers(options.league.value, options.type.value, options.range.value),
    enabled: computed(() => options.enabled.value
      && Boolean(options.league.value)
      && (!options.demo?.value || demoExchangeReady(options))),
    staleTime: EXCHANGE_STALE_MS
  })

  const currentData = computed(() => {
    const data = query.data.value
    if (!data) return undefined
    if (data.league !== options.league.value || data.type !== options.type.value || data.range !== options.range.value) return undefined
    return data
  })

  return { ...query, currentData }
}

function demoExchangeReady(options: {
  league: Ref<string>
  type: Ref<ExchangeType>
  demoExchange?: Ref<ExchangeApiResponse | undefined>
}) {
  const exchange = options.demoExchange?.value
  return Boolean(exchange && exchange.league === options.league.value && exchange.type === options.type.value)
}

function sameHistorySource(
  previousKey: QueryKey | undefined,
  options: { league: Ref<string>, type: Ref<ExchangeType>, target: Ref<string>, demo?: Ref<boolean> }
) {
  if (!previousKey) return false
  return previousKey[1] === options.league.value
    && previousKey[2] === options.type.value
    && previousKey[3] === options.target.value
    && previousKey[6] === (options.demo?.value ? 'demo' : 'real')
}

/** Recorded GGG Currency Exchange trades of one item (`/api/ggg-exchange/item`), refreshed with the hourly data. */
export function useGggItemExchange(options: {
  league: Ref<string>
  type: Ref<ExchangeType>
  id: Ref<string>
  range: Ref<RangeMode>
  enabled: Ref<boolean>
}) {
  const query = useQuery({
    queryKey: computed(() => ['ggg-exchange-item', options.league.value, options.type.value, options.id.value, options.range.value]),
    queryFn: () => $fetch<GggItemExchangeResponse>('/api/ggg-exchange/item', {
      query: { league: options.league.value, type: options.type.value, id: options.id.value, range: options.range.value }
    }),
    enabled: computed(() => options.enabled.value && Boolean(options.league.value) && Boolean(options.id.value)),
    staleTime: EXCHANGE_STALE_MS
  })
  const currentData = computed(() => {
    const data = query.data.value
    if (!data) return undefined
    if (data.league !== options.league.value || data.type !== options.type.value || data.id !== options.id.value || data.range !== options.range.value) return undefined
    return data
  })
  return { ...query, currentData }
}

/** GGG exchange volume of the last 24 hours for every matched line of a league (`/api/ggg-exchange/volumes`). */
export function useGggVolumes(league: Ref<string>, enabled: Ref<boolean>) {
  const query = useQuery({
    queryKey: computed(() => ['ggg-exchange-volumes', league.value]),
    queryFn: () => $fetch<GggVolumesResponse>('/api/ggg-exchange/volumes', { query: { league: league.value } }),
    enabled: computed(() => enabled.value && Boolean(league.value)),
    staleTime: EXCHANGE_STALE_MS
  })
  const currentData = computed(() => {
    const data = query.data.value
    return data && data.league === league.value && data.status === 'ok' ? data : undefined
  })
  return { ...query, currentData }
}

/** Items that kept their value best in Divine Orbs over the last days (`/api/ggg-exchange/stability`). */
export function useGggStability(league: Ref<string>, enabled: Ref<boolean>) {
  const query = useQuery({
    queryKey: computed(() => ['ggg-exchange-stability', league.value]),
    queryFn: () => $fetch<GggStabilityResponse>('/api/ggg-exchange/stability', { query: { league: league.value } }),
    enabled: computed(() => enabled.value && Boolean(league.value)),
    staleTime: EXCHANGE_STALE_MS
  })
  const currentData = computed(() => {
    const data = query.data.value
    return data && data.league === league.value ? data : undefined
  })
  return { ...query, currentData }
}

/** How far the items of a league are below their 3 day high (`/api/ggg-exchange/drops`). */
export function useGggDrops(league: Ref<string>, enabled: Ref<boolean>) {
  const query = useQuery({
    queryKey: computed(() => ['ggg-exchange-drops', league.value]),
    queryFn: () => $fetch<GggDropsResponse>('/api/ggg-exchange/drops', { query: { league: league.value } }),
    enabled: computed(() => enabled.value && Boolean(league.value)),
    staleTime: EXCHANGE_STALE_MS
  })
  const currentData = computed(() => {
    const data = query.data.value
    return data && data.league === league.value && data.status === 'ok' ? data : undefined
  })
  return { ...query, currentData }
}

/** Experimental: direct rates against a main currency vs. the detour over the other two (`/api/ggg-exchange/arbitrage`). */
export function useGggArbitrage(league: Ref<string>, base: Ref<GggArbitrageCurrency>, window: Ref<GggArbitrageWindow>, enabled: Ref<boolean>) {
  const query = useQuery({
    queryKey: computed(() => ['ggg-exchange-arbitrage', league.value, base.value, window.value]),
    queryFn: () => $fetch<GggArbitrageResponse>('/api/ggg-exchange/arbitrage', { query: { league: league.value, base: base.value, window: window.value } }),
    enabled: computed(() => enabled.value && Boolean(league.value)),
    staleTime: EXCHANGE_STALE_MS,
    refetchInterval: EXCHANGE_STALE_MS
  })
  const currentData = computed(() => {
    const data = query.data.value
    return data && data.league === league.value && data.base === base.value && data.windowHours === window.value ? data : undefined
  })
  return { ...query, currentData }
}
