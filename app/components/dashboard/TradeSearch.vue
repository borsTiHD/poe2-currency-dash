<script setup lang="ts">
import type { TradeSearchResponse } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { formatRate } from '~/utils/rates'

const props = defineProps<{ league: string }>()

const baseType = ref('')
const name = ref('')
const rarity = ref<'normal' | 'magic' | 'rare' | 'unique' | 'any'>('normal')
const minItemLevel = ref('')
const minQuality = ref('')
const loading = ref(false)
const error = ref<string | null>(null)
const result = ref<TradeSearchResponse | null>(null)

const rarityOptions = [
  { label: 'Normal', value: 'normal' },
  { label: 'Any', value: 'any' },
  { label: 'Magic', value: 'magic' },
  { label: 'Rare', value: 'rare' },
  { label: 'Unique', value: 'unique' }
]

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
  return quote ? new Date(quote.fetchedAt).toLocaleString() : ''
})

watch(() => props.league, () => {
  result.value = null
  error.value = null
})

async function submitSearch() {
  if (!props.league) {
    error.value = 'Select a league first.'
    return
  }
  const base = baseType.value.trim()
  const itemName = name.value.trim()
  if (!base && !itemName) {
    error.value = 'Enter a base type or an item name.'
    return
  }
  const query: Record<string, string | number> = {
    league: props.league,
    rarity: rarity.value
  }
  if (base) query.baseType = base
  if (itemName) query.name = itemName
  if (minItemLevel.value.trim()) query.minItemLevel = Number(minItemLevel.value)
  if (minQuality.value.trim()) query.minQuality = Number(minQuality.value)

  loading.value = true
  error.value = null
  try {
    result.value = await $fetch<TradeSearchResponse>('/api/trade/search', { query })
  } catch (err) {
    const e = err as { statusMessage?: string, message?: string, data?: { message?: string } }
    error.value = e.statusMessage || e.data?.message || e.message || 'Trade search failed.'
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
            Trade price check
          </h2>
          <UBadge
            color="neutral"
            variant="outline"
            size="sm"
          >
            GGG Trade
          </UBadge>
        </div>
        <p class="text-xs text-muted">
          Search base items or items on the official Path of Exile 2 trade site via this server.
        </p>
      </div>
    </template>

    <UAlert
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      description="This search queries the GGG Trade API through our server. It uses the shared, throttled server budget and cached results — not your personal rate limit. Results are price estimates, not a guarantee; not affiliated with Grinding Gear Games."
      class="rounded-lg"
    />

    <form
      class="grid gap-3 sm:grid-cols-2 xl:grid-cols-12"
      @submit.prevent="submitSearch"
    >
      <div class="space-y-1.5 xl:col-span-3">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Base type</label>
        <UInput
          v-model="baseType"
          placeholder="e.g. Heavy Belt"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-3">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Item name (optional)</label>
        <UInput
          v-model="name"
          placeholder="e.g. Headhunter"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-2">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Rarity</label>
        <USelect
          v-model="rarity"
          :items="rarityOptions"
          value-key="value"
          label-key="label"
          class="w-full"
        />
      </div>
      <div class="space-y-1.5 xl:col-span-1">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Min ilvl</label>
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
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Min quality</label>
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
          Search
        </UButton>
      </div>
    </form>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="Trade search failed"
      :description="error"
      class="rounded-lg"
    />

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
            {{ result.query.rarity === 'any' ? 'Any rarity' : result.query.rarity }}
            <template v-if="result.query.minItemLevel !== undefined">
              · ilvl {{ result.query.minItemLevel }}+
            </template>
            <template v-if="result.query.minQuality !== undefined">
              · quality {{ result.query.minQuality }}%+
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
            Cached
          </UBadge>
          <UBadge
            color="neutral"
            variant="subtle"
            size="sm"
            class="tabular-nums"
          >
            {{ result.quote.listingCount }} listings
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
          Median of {{ result.quote.sampleCount }} sampled listings · fetched {{ updatedLabel }}
        </p>
        <UButton
          :to="result.quote.tradeUrl"
          target="_blank"
          rel="noopener noreferrer"
          color="neutral"
          variant="outline"
          size="xs"
          icon="i-lucide-external-link"
        >
          Open on GGG Trade
        </UButton>
      </div>
    </div>

    <UAlert
      v-else-if="result && !result.quote"
      color="neutral"
      variant="subtle"
      icon="i-lucide-search-x"
      :description="result.message ?? 'No matching listings found.'"
      class="rounded-lg"
    />
  </UCard>
</template>
