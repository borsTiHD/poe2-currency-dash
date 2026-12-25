<script setup lang="ts">
import type { TrackedItemProfile, TrackedItemsResponse, TradeSearchResponse } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { findTrackedItemMatches } from '~~/shared/utils/trackedItemMatch'
import { formatRate } from '~/utils/rates'
import { currencyDetailLink } from '~/utils/routes'
import {
  normalizeTradeSearchForm,
  parseTradeSearchRouteQuery as parseRouteQuery,
  tradeSearchOptionalNumber,
  tradeSearchToUrlQuery as toUrlQuery,
  type TradeSearchFormState as SearchQueryState,
  type TradeSearchRarity as Rarity
} from '~/utils/tradeSearchForm'

const { t, locale } = useI18n()
const demoBuild = useDemoBuild()
const { tradeMinListingAgeSeconds } = useAppFeatures()
const { data: trackedItemsData } = useFetch<TrackedItemsResponse>('/api/tracked-items', {
  key: 'tracked-items',
  default: () => ({ items: [], refreshing: [], nextRunAt: null })
})
const trackedItems = computed(() => trackedItemsData.value?.items ?? [])
const route = useRoute()
const router = useRouter()
const league = defineModel<string>('league', { required: true })
const props = defineProps<{ preferredCurrencyId?: string }>()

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

const quoteRows = computed<Array<{ id: string, label: string, value: number, image?: string }>>(() => {
  const quote = result.value?.quote
  if (!quote) return []
  const rows: Array<{ id: string, label: string, value: number, image?: string }> = []
  const orderedIds = [...TYPICAL_CURRENCY_IDS].sort((a, b) =>
    Number(b === props.preferredCurrencyId) - Number(a === props.preferredCurrencyId)
  )
  for (const id of orderedIds) {
    const value = quote.prices[id]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    rows.push({ id, label: TYPICAL_CURRENCY_META[id].name, value, image: TYPICAL_CURRENCY_META[id].image })
  }
  if (rows.length) return rows
  return [{ id: 'primary', label: quote.primary, value: quote.estimate }]
})

const updatedLabel = computed(() => {
  const quote = result.value?.quote
  return quote ? new Date(quote.fetchedAt).toLocaleString(locale.value) : ''
})

const trackedMatches = computed(() => findTrackedItemMatches({
  baseType: baseType.value,
  name: name.value,
  rarity: rarity.value,
  minItemLevel: tradeSearchOptionalNumber(minItemLevel.value),
  minQuality: tradeSearchOptionalNumber(minQuality.value)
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
  return currencyDetailLink(profile.id, {
    league: league.value,
    type: 'TrackedItems'
  })
}

const openTradeUrl = computed(() =>
  result.value?.quote?.tradeUrl ?? result.value?.tradeUrl ?? fallbackTradeUrl.value ?? null
)

function currentQueryState(): SearchQueryState {
  return normalizeTradeSearchForm({
    league: league.value,
    baseType: baseType.value,
    name: name.value,
    rarity: rarity.value,
    minItemLevel: minItemLevel.value,
    minQuality: minQuality.value
  })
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

const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase'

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
  const minItemLevelValue = tradeSearchOptionalNumber(minItemLevel.value)
  const minQualityValue = tradeSearchOptionalNumber(minQuality.value)
  if (minItemLevelValue !== undefined) query.minItemLevel = minItemLevelValue
  if (minQualityValue !== undefined) query.minQuality = minQualityValue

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
  <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
    <section class="min-w-0 border border-default bg-elevated">
      <header class="border-b border-default px-4 py-3 sm:px-5">
        <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('tradeSearch.title') }}
          </h2>
          <span class="font-condensed text-xs font-semibold tracking-[0.12em] text-primary uppercase">
            {{ t('tradeSearch.badge') }}
          </span>
        </div>
        <p class="text-xs text-muted">
          {{ demoBuild ? t('demoBuild.tradeSubtitle') : t('tradeSearch.subtitle') }}
        </p>
      </header>

      <form
        class="grid gap-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-6"
        @submit.prevent="submitSearch"
      >
        <div class="lg:col-span-3">
          <label :class="fieldLabel">{{ t('tradeSearch.baseType') }}</label>
          <UInput
            v-model="baseType"
            :placeholder="t('tradeSearch.baseTypePlaceholder')"
            size="lg"
            class="w-full"
          />
        </div>
        <div class="lg:col-span-3">
          <label :class="fieldLabel">{{ t('tradeSearch.itemName') }}</label>
          <UInput
            v-model="name"
            :placeholder="t('tradeSearch.itemNamePlaceholder')"
            size="lg"
            class="w-full"
          />
        </div>
        <div class="lg:col-span-2">
          <label :class="fieldLabel">{{ t('tradeSearch.rarity') }}</label>
          <USelect
            v-model="rarity"
            :items="rarityOptions"
            value-key="value"
            label-key="label"
            class="w-full"
          />
        </div>
        <div>
          <label :class="fieldLabel">{{ t('tradeSearch.minIlvl') }}</label>
          <UInput
            v-model="minItemLevel"
            type="number"
            min="0"
            max="100"
            placeholder="0"
            class="w-full"
          />
        </div>
        <div>
          <label :class="fieldLabel">{{ t('tradeSearch.minQuality') }}</label>
          <UInput
            v-model="minQuality"
            type="number"
            min="0"
            max="100"
            placeholder="0"
            class="w-full"
          />
        </div>
        <div class="flex items-end sm:col-span-2 lg:col-span-2">
          <UButton
            type="submit"
            color="primary"
            size="md"
            icon="i-lucide-search"
            :loading="loading"
            class="w-full justify-center"
          >
            {{ t('tradeSearch.search') }}
          </UButton>
        </div>
      </form>

      <p class="flex gap-2 border-t border-default px-4 py-3 text-xs leading-5 text-dimmed sm:px-5">
        <UIcon
          name="i-lucide-info"
          class="mt-0.5 size-3.5 shrink-0"
        />
        {{ demoBuild ? t('demoBuild.tradeDisclaimer') : t('tradeSearch.disclaimer') }}
      </p>
    </section>

    <div class="min-w-0 space-y-4">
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
        />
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

      <article
        v-else-if="result?.quote"
        class="border border-t-2 border-default border-t-primary bg-elevated"
      >
        <div class="space-y-1 p-4">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="flex min-w-0 items-center gap-3">
              <img
                v-if="result.quote.icon"
                :src="result.quote.icon"
                alt=""
                class="size-12 shrink-0 object-contain"
                loading="lazy"
              >
              <h3 class="min-w-0 font-condensed text-lg font-semibold tracking-wide text-highlighted">
                {{ result.query.name || result.query.baseType }}
              </h3>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <UBadge
                v-if="result.quote.cached"
                color="neutral"
                variant="subtle"
              >
                {{ t('tradeSearch.cached') }}
              </UBadge>
              <UBadge
                color="neutral"
                variant="outline"
              >
                {{ t('tradeSearch.listings', { count: result.quote.listingCount }) }}
              </UBadge>
            </div>
          </div>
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

        <dl class="divide-y divide-default border-y border-default">
          <div
            v-for="row in quoteRows"
            :key="row.id"
            class="flex items-center gap-3 px-4 py-3"
          >
            <img
              v-if="row.image"
              :src="row.image"
              alt=""
              class="size-7 object-contain"
              loading="lazy"
            >
            <dt class="flex-1 text-sm text-muted">
              {{ row.label }}
            </dt>
            <dd class="text-2xl font-semibold tracking-tight text-highlighted">
              {{ formatRate(row.value) }}
            </dd>
          </div>
        </dl>

        <div class="flex flex-wrap items-center justify-between gap-2 p-4 text-xs text-muted">
          <div class="flex items-center gap-1">
            <p>
              {{ t(`tradeSearch.estimateLine.${result.quote.method}`, { sample: result.quote.sampleCount, time: updatedLabel }) }}
            </p>
            <UPopover
              mode="hover"
              :content="{ side: 'top' }"
            >
              <UButton
                icon="i-lucide-info"
                color="neutral"
                variant="ghost"
                size="xs"
                :aria-label="t('tradeSearch.estimateHelpTitle')"
              />
              <template #content>
                <div class="max-w-sm space-y-2 p-3 text-xs">
                  <p class="font-medium text-highlighted">
                    {{ t('tradeSearch.estimateHelpTitle') }}
                  </p>
                  <ol class="list-decimal space-y-1 pl-4 text-muted">
                    <li>{{ t('tradeSearch.estimateHelpSearch', { sample: result.quote.sampleCount, total: result.quote.totalMatches }) }}</li>
                    <li v-if="tradeMinListingAgeSeconds > 0">
                      {{ t('tradeSearch.estimateHelpRecent', { seconds: tradeMinListingAgeSeconds }) }}
                    </li>
                    <li>{{ t('tradeSearch.estimateHelpConvert') }}</li>
                    <li>{{ t(`tradeSearch.estimateHelpMethod.${result.quote.method}`) }}</li>
                  </ol>
                  <p class="text-toned">
                    {{ t('tradeSearch.estimateHelpStats', { min: formatRate(result.quote.min), median: formatRate(result.quote.median), currency: result.quote.primary }) }}
                  </p>
                  <p class="text-muted">
                    {{ t('tradeSearch.estimateHelpFilters') }}
                  </p>
                  <p class="text-dimmed">
                    {{ t('tradeSearch.estimateHelpDisclaimer') }}
                  </p>
                  <p class="text-dimmed">
                    {{ t('tradeSearch.estimateHelpConfig') }}
                  </p>
                </div>
              </template>
            </UPopover>
          </div>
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
      </article>

      <div
        v-else-if="result && !result.quote"
        class="space-y-2"
      >
        <UAlert
          color="neutral"
          variant="subtle"
          icon="i-lucide-search-x"
          :description="result.message ?? t('tradeSearch.noListings')"
        />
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

      <div
        v-else
        class="flex min-h-40 flex-col items-center justify-center gap-2 border border-dashed border-accented px-6 py-10 text-center"
      >
        <UIcon
          :name="loading ? 'i-lucide-loader-circle' : 'i-lucide-scale'"
          class="size-6 text-primary"
          :class="loading ? 'animate-spin' : ''"
        />
        <p class="max-w-xs text-sm text-muted">
          {{ loading ? t('common.loading') : t('tradeSearch.enterCriteria') }}
        </p>
      </div>

      <section
        v-if="trackedMatches.length"
        class="border border-primary/40 bg-primary/5"
      >
        <header class="flex items-center gap-2 border-b border-primary/30 px-4 py-2.5">
          <UIcon
            name="i-lucide-chart-candlestick"
            class="size-4 text-primary"
          />
          <h3 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('tradeSearch.trackedMatchesTitle') }}
          </h3>
        </header>
        <ul class="divide-y divide-default">
          <li
            v-for="match in trackedMatches"
            :key="match.profile.id"
            class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
          >
            <div class="min-w-0 space-y-0.5">
              <p class="truncate text-sm font-medium text-highlighted">
                {{ trackedProfileLabel(match.profile) }}
              </p>
              <p class="text-xs text-muted">
                {{ trackedProfileMeta(match.profile) }} ·
                <span :class="match.kind === 'exact' ? 'text-primary' : ''">
                  {{ match.kind === 'exact' ? t('tradeSearch.trackedExact') : t('tradeSearch.trackedPossible') }}
                </span>
              </p>
            </div>
            <UButton
              :to="trackedItemLink(match.profile)"
              color="primary"
              variant="outline"
              size="xs"
              trailing-icon="i-lucide-arrow-up-right"
            >
              {{ t('tradeSearch.viewTrackedHistory') }}
            </UButton>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
