<script setup lang="ts">
import type { TrackedItemProfile, TrackedItemsResponse, TradeSearchResponse } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { findTrackedItemMatches } from '~~/shared/utils/trackedItemMatch'
import { formatRate } from '~/utils/rates'

type Rarity = 'normal' | 'magic' | 'rare' | 'unique' | 'any'

interface SearchQueryState {
  league: string
  baseType: string
  name: string
  rarity: Rarity
  minItemLevel: string
  minQuality: string
}

const { t, locale } = useI18n()
const { data: trackedItemsData } = useFetch<TrackedItemsResponse>('/api/tracked-items', {
  key: 'tracked-items',
  default: () => ({ items: [] })
})
const trackedItems = computed(() => trackedItemsData.value?.items ?? [])
const route = useRoute()
const router = useRouter()
const league = defineModel<string>('league', { required: true })

function queryText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function parseRarityValue(value: unknown): Rarity {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return ['normal', 'magic', 'rare', 'unique', 'any'].includes(normalized) ? normalized as Rarity : 'normal'
}

function parseRouteQuery(query: Record<string, unknown>): SearchQueryState {
  return {
    league: queryText(query.league),
    baseType: queryText(query.baseType),
    name: queryText(query.name),
    rarity: parseRarityValue(query.rarity),
    minItemLevel: queryText(query.minItemLevel),
    minQuality: queryText(query.minQuality)
  }
}

const initialQuery = parseRouteQuery(route.query)
const baseType = ref(initialQuery.baseType)
const name = ref(initialQuery.name)
const rarity = ref<Rarity>(initialQuery.rarity)
const minItemLevel = ref(initialQuery.minItemLevel)
const minQuality = ref(initialQuery.minQuality)
const loading = ref(false)
const error = ref<string | null>(null)
const result = ref<TradeSearchResponse | null>(null)
const fallbackTradeUrl = ref<string | null>(null)
const pendingAutoSearch = ref(import.meta.client && Boolean(initialQuery.baseType || initialQuery.name))
const lastSyncedKey = ref('')
let syncTimer: ReturnType<typeof setTimeout> | null = null

const rarityOptions = computed(() => [
  { label: t('tradeSearch.rarities.normal'), value: 'normal' },
  { label: t('tradeSearch.rarities.any'), value: 'any' },
  { label: t('tradeSearch.rarities.magic'), value: 'magic' },
  { label: t('tradeSearch.rarities.rare'), value: 'rare' },
  { label: t('tradeSearch.rarities.unique'), value: 'unique' }
])

const quoteRows = computed<Array<{ id: string, label: string, value: number }>>(() => {
  const quote = result.value?.quote
  if (!quote) return []
  const rows: Array<{ id: string, label: string, value: number }> = []
  for (const id of TYPICAL_CURRENCY_IDS) {
    const value = quote.prices[id]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    rows.push({ id, label: TYPICAL_CURRENCY_META[id].name, value })
  }
  if (rows.length) return rows
  return [{ id: 'primary', label: quote.primary, value: quote.median }]
})

const updatedLabel = computed(() => {
  const quote = result.value?.quote
  return quote ? new Date(quote.fetchedAt).toLocaleString(locale.value) : ''
})

function optionalNumber(value: string): number | undefined {
  if (!value.trim()) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

const trackedMatches = computed(() => findTrackedItemMatches({
  baseType: baseType.value,
  name: name.value,
  rarity: rarity.value,
  minItemLevel: optionalNumber(minItemLevel.value),
  minQuality: optionalNumber(minQuality.value)
}, trackedItems.value))

function trackedProfileLabel(profile: TrackedItemProfile): string {
  return profile.label?.trim()
    || (profile.name && profile.baseType ? `${profile.name} (${profile.baseType})` : profile.name ?? profile.baseType ?? profile.id)
}

function trackedProfileMeta(profile: TrackedItemProfile): string {
  const rarity = profile.rarity ?? (profile.name ? 'unique' : 'normal')
  const parts = [t(`tradeSearch.rarities.${rarity}`)]
  if (profile.minItemLevel !== undefined) parts.push(t('tradeSearch.trackedProfileLevel', { value: profile.minItemLevel }))
  if (profile.minQuality !== undefined && profile.minQuality > 0) {
    parts.push(t('tradeSearch.trackedProfileQuality', { value: profile.minQuality }))
  }
  if (profile.corrupted === true) parts.push(t('tradeSearch.trackedProfileCorrupted'))
  return parts.join(' · ')
}

function trackedItemLink(profile: TrackedItemProfile) {
  return {
    path: `/currency/${encodeURIComponent(profile.id)}`,
    query: {
      ...(league.value ? { league: league.value } : {}),
      type: 'TrackedItems'
    }
  }
}

const openTradeUrl = computed(() =>
  result.value?.quote?.tradeUrl ?? result.value?.tradeUrl ?? fallbackTradeUrl.value ?? null
)

function currentQueryState(): SearchQueryState {
  return {
    league: league.value.trim(),
    baseType: baseType.value.trim(),
    name: name.value.trim(),
    rarity: rarity.value,
    minItemLevel: minItemLevel.value.trim(),
    minQuality: minQuality.value.trim()
  }
}

function toUrlQuery(state: SearchQueryState): Record<string, string> {
  const query: Record<string, string> = {}
  if (state.league) query.league = state.league
  if (state.baseType) query.baseType = state.baseType
  if (state.name) query.name = state.name
  if (state.rarity !== 'normal') query.rarity = state.rarity
  if (state.minItemLevel) query.minItemLevel = state.minItemLevel
  if (state.minQuality) query.minQuality = state.minQuality
  return query
}

function queryKey(state: SearchQueryState): string {
  return JSON.stringify(state)
}

function syncUrl() {
  if (!import.meta.client) return
  const state = currentQueryState()
  const nextKey = queryKey(state)
  if (nextKey === lastSyncedKey.value) return
  lastSyncedKey.value = nextKey
  const currentKey = queryKey(parseRouteQuery(route.query))
  if (currentKey === nextKey) return
  void router.replace({ query: toUrlQuery(state) })
}

function runAutoSearchIfReady() {
  if (!import.meta.client || !pendingAutoSearch.value || !league.value) return
  pendingAutoSearch.value = false
  void submitSearch()
}

watch(() => league.value, () => {
  result.value = null
  error.value = null
  fallbackTradeUrl.value = null
  runAutoSearchIfReady()
})

watch([baseType, name, rarity, minItemLevel, minQuality, league], () => {
  if (!import.meta.client) return
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(syncUrl, 120)
})

watch(() => route.query, (query) => {
  if (!import.meta.client) return
  const parsed = parseRouteQuery(query)
  const key = queryKey(parsed)
  if (key === lastSyncedKey.value) return
  lastSyncedKey.value = key
  if (parsed.league && parsed.league !== league.value) league.value = parsed.league
  baseType.value = parsed.baseType
  name.value = parsed.name
  rarity.value = parsed.rarity
  minItemLevel.value = parsed.minItemLevel
  minQuality.value = parsed.minQuality
  result.value = null
  error.value = null
  fallbackTradeUrl.value = null
  pendingAutoSearch.value = Boolean(parsed.baseType || parsed.name)
  runAutoSearchIfReady()
})

onMounted(() => {
  runAutoSearchIfReady()
})

onBeforeUnmount(() => {
  if (syncTimer) clearTimeout(syncTimer)
})

async function submitSearch() {
  if (!league.value) {
    error.value = t('tradeSearch.selectLeagueFirst')
    return
  }
  const base = baseType.value.trim()
  const itemName = name.value.trim()
  if (!base && !itemName) {
    error.value = t('tradeSearch.enterCriteria')
    return
  }
  syncUrl()
  const query: Record<string, string | number> = {
    league: league.value,
    rarity: rarity.value
  }
  if (base) query.baseType = base
  if (itemName) query.name = itemName
  if (minItemLevel.value.trim()) query.minItemLevel = Number(minItemLevel.value)
  if (minQuality.value.trim()) query.minQuality = Number(minQuality.value)

  loading.value = true
  error.value = null
  fallbackTradeUrl.value = null
  try {
    const response = await $fetch<TradeSearchResponse>('/api/trade/search', { query })
    result.value = response
    fallbackTradeUrl.value = response.tradeUrl ?? response.quote?.tradeUrl ?? null
  } catch (err) {
    const e = err as {
      statusMessage?: string
      message?: string
      data?: { message?: string, tradeUrl?: string, data?: { tradeUrl?: string } }
    }
    error.value = e.statusMessage || e.data?.message || e.message || t('tradeSearch.failed')
    fallbackTradeUrl.value = e.data?.tradeUrl ?? e.data?.data?.tradeUrl ?? null
    result.value = null
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <UCard
    :ui="{
      root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated overflow-hidden',
      header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
      body: 'p-4 sm:p-5 space-y-4'
    }"
  >
    <template #header>
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <h2 class="text-base font-semibold text-highlighted">
            {{ t('tradeSearch.title') }}
          </h2>
          <UBadge
            color="neutral"
            variant="outline"
            size="sm"
          >
            {{ t('tradeSearch.badge') }}
          </UBadge>
        </div>
        <p class="text-xs text-muted">
          {{ t('tradeSearch.subtitle') }}
        </p>
      </div>
    </template>

    <UAlert
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      :description="t('tradeSearch.disclaimer')"
      class="rounded-lg"
    />

    <form
      class="grid gap-3 sm:grid-cols-2 xl:grid-cols-12"
      @submit.prevent="submitSearch"
    >
      <div class="space-y-1.5 xl:col-span-3">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{{ t('tradeSearch.baseType') }}</label>
        <UInput
          v-model="baseType"
          :placeholder="t('tradeSearch.baseTypePlaceholder')"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-3">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{{ t('tradeSearch.itemName') }}</label>
        <UInput
          v-model="name"
          :placeholder="t('tradeSearch.itemNamePlaceholder')"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-2">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{{ t('tradeSearch.rarity') }}</label>
        <USelect
          v-model="rarity"
          :items="rarityOptions"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-1">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{{ t('tradeSearch.minIlvl') }}</label>
        <UInput
          v-model="minItemLevel"
          type="number"
          min="0"
          max="100"
          placeholder="0"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-1">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{{ t('tradeSearch.minQuality') }}</label>
        <UInput
          v-model="minQuality"
          type="number"
          min="0"
          max="100"
          placeholder="0"
          class="w-full"
        />
      </div>
      <div class="flex items-end xl:col-span-2">
        <UButton
          type="submit"
          color="primary"
          icon="i-lucide-search"
          :loading="loading"
          class="w-full justify-center cursor-pointer"
        >
          {{ t('tradeSearch.search') }}
        </UButton>
      </div>
    </form>

    <div
      v-if="trackedMatches.length"
      class="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2"
    >
      <div class="flex items-center gap-2">
        <UIcon
          name="i-lucide-chart-candlestick"
          class="size-4 text-primary"
        />
        <p class="text-xs font-semibold uppercase tracking-[0.06em] text-highlighted">
          {{ t('tradeSearch.trackedMatchesTitle') }}
        </p>
      </div>
      <div class="space-y-2">
        <div
          v-for="match in trackedMatches"
          :key="match.profile.id"
          class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-default/70 bg-elevated/70 px-3 py-2"
        >
          <div class="min-w-0 space-y-0.5">
            <p class="truncate text-sm font-medium text-highlighted">
              {{ trackedProfileLabel(match.profile) }}
            </p>
            <p class="text-xs text-muted">
              {{ trackedProfileMeta(match.profile) }}
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <UBadge
              :color="match.kind === 'exact' ? 'primary' : 'neutral'"
              variant="subtle"
              size="sm"
            >
              {{ match.kind === 'exact' ? t('tradeSearch.trackedExact') : t('tradeSearch.trackedPossible') }}
            </UBadge>
            <UButton
              :to="trackedItemLink(match.profile)"
              color="primary"
              variant="soft"
              size="xs"
              icon="i-lucide-chart-candlestick"
            >
              {{ t('tradeSearch.viewTrackedHistory') }}
            </UButton>
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="error"
      class="space-y-2"
    >
      <UAlert
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('tradeSearch.searchFailedTitle')"
        :description="error"
        class="rounded-lg"
      />
      <div
        v-if="openTradeUrl"
        class="flex justify-end"
      >
        <UButton
          :to="openTradeUrl"
          target="_blank"
          rel="noopener noreferrer"
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-lucide-external-link"
        >
          {{ t('tradeSearch.openOnTrade') }}
        </UButton>
      </div>
    </div>

    <div
      v-else-if="result?.quote"
      class="rounded-lg border border-default/70 bg-default/30 p-4 space-y-3"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="space-y-0.5">
          <p class="text-sm font-medium text-highlighted">
            {{ result.query.name || result.query.baseType }}
          </p>
          <p class="text-xs text-muted">
            {{ result.query.rarity === 'any' ? t('tradeSearch.anyRarity') : t(`tradeSearch.rarities.${result.query.rarity ?? 'normal'}`) }}
            <template v-if="result.query.minItemLevel !== undefined">
              {{ t('tradeSearch.itemLevelSuffix', { value: result.query.minItemLevel }) }}
            </template>
            <template v-if="result.query.minQuality !== undefined">
              {{ t('tradeSearch.qualitySuffix', { value: result.query.minQuality }) }}
            </template>
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <UBadge
            v-if="result.quote.cached"
            color="neutral"
            variant="subtle"
            size="sm"
          >
            {{ t('tradeSearch.cached') }}
          </UBadge>
          <UBadge
            color="neutral"
            variant="subtle"
            size="sm"
            class="tabular-nums"
          >
            {{ t('tradeSearch.listings', { count: result.quote.listingCount }) }}
          </UBadge>
        </div>
      </div>

      <div class="grid gap-2 sm:grid-cols-3">
        <div
          v-for="row in quoteRows"
          :key="row.id"
          class="rounded-md border border-default/70 bg-elevated/60 px-3 py-2"
        >
          <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
            {{ row.label }}
          </p>
          <p class="mt-0.5 text-lg font-semibold tabular-nums text-highlighted">
            {{ formatRate(row.value) }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <p>
          {{ t('tradeSearch.medianLine', { sample: result.quote.sampleCount, time: updatedLabel }) }}
        </p>
        <UButton
          v-if="openTradeUrl"
          :to="openTradeUrl"
          target="_blank"
          rel="noopener noreferrer"
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-lucide-external-link"
        >
          {{ t('tradeSearch.openOnTrade') }}
        </UButton>
      </div>
    </div>

    <div
      v-else-if="result && !result.quote"
      class="space-y-2"
    >
      <UAlert
        color="neutral"
        variant="subtle"
        icon="i-lucide-search-x"
        :description="result.message ?? t('tradeSearch.noListings')"
        class="rounded-lg"
      />
      <div
        v-if="openTradeUrl"
        class="flex justify-end"
      >
        <UButton
          :to="openTradeUrl"
          target="_blank"
          rel="noopener noreferrer"
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-lucide-external-link"
        >
          {{ t('tradeSearch.openOnTrade') }}
        </UButton>
      </div>
    </div>
  </UCard>
</template>
