<script setup lang="ts">
import type { ExchangeApiResponse, ExchangeType, TrackedItemProfile, TrackedItemsResponse } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { findTrackedItemMatches } from '~~/shared/utils/trackedItemMatch'
import { resolveTypicalCurrencyPrimaryValues, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useExchanges, useItemList } from '~/composables/usePoeApi'
import { findKnownItems, type PriceCheckSearch } from '~/utils/priceCheck'
import { formatRateDisplay } from '~/utils/rates'
import { currencyDetailLink } from '~/utils/routes'

const props = defineProps<{ league: string, search: PriceCheckSearch | null, targetId: TypicalCurrencyId }>()
const { t } = useI18n()

const { data: trackedItems } = useFetch<TrackedItemsResponse>('/api/tracked-items', {
  key: 'tracked-items',
  default: () => ({ items: [], refreshing: [], nextRunAt: null })
})
const league = computed(() => props.league)
const criteria = computed(() => props.search?.criteria ?? {})
const itemList = useItemList(league, computed(() => Boolean(props.search)))

function trackedLabel(profile: TrackedItemProfile): string {
  return profile.label?.trim()
    || (profile.name && profile.baseType ? `${profile.name} (${profile.baseType})` : profile.name ?? profile.baseType ?? profile.id)
}

const matches = computed<Array<{ type: ExchangeType, id: string, name: string, note: string }>>(() => [
  ...findKnownItems(criteria.value, itemList.currentData.value?.items ?? [])
    .filter(item => item.type !== TRACKED_ITEMS_TYPE)
    .map(item => ({ type: item.type, id: item.id, name: item.name, note: item.baseType ?? '' })),
  ...findTrackedItemMatches(criteria.value, trackedItems.value?.items ?? [])
    .map(match => ({
      type: TRACKED_ITEMS_TYPE as ExchangeType,
      id: match.profile.id,
      name: trackedLabel(match.profile),
      note: match.kind === 'exact' ? t('priceCheck.known.tracked') : t('priceCheck.known.trackedPossible')
    }))
])
const types = computed(() => [...new Set(matches.value.map(match => match.type))])
const exchanges = useExchanges(league, types)

const rows = computed(() => matches.value.map((match) => {
  const data = exchanges.value[types.value.indexOf(match.type)]?.data as ExchangeApiResponse | undefined
  const current = data?.league === props.league && data.type === match.type ? data : undefined
  const line = current?.lines.find(entry => entry.id === match.id)
  const target = current ? resolveTypicalCurrencyPrimaryValues(current.core)[props.targetId] : undefined
  return {
    ...match,
    image: line?.image ?? current?.items.find(entry => entry.id === match.id)?.image,
    price: line && target ? line.primaryValue / target : undefined,
    to: currencyDetailLink(match.id, { league: props.league, type: match.type })
  }
}))
</script>

<template>
  <section
    v-if="rows.length"
    class="border border-default bg-elevated"
  >
    <header class="border-b border-default px-4 py-2.5">
      <h2 class="font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
        {{ t('priceCheck.known.title') }}
      </h2>
    </header>
    <ul class="divide-y divide-default">
      <li
        v-for="row in rows"
        :key="`${row.type}:${row.id}`"
      >
        <NuxtLink
          :to="row.to"
          class="flex items-center gap-3 px-4 py-2.5 hover:bg-accented/50"
        >
          <img
            v-if="row.image"
            :src="row.image"
            alt=""
            class="size-8 shrink-0 object-contain"
            loading="lazy"
          >
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium break-words text-highlighted">{{ row.name }}</span>
            <span
              v-if="row.note"
              class="block text-xs text-muted"
            >{{ row.note }}</span>
          </span>
          <span
            v-if="row.price !== undefined"
            class="flex shrink-0 items-center gap-1.5 text-lg font-semibold text-highlighted tabular-nums"
          >
            {{ formatRateDisplay(row.price) }}
            <img
              :src="TYPICAL_CURRENCY_META[targetId].image"
              :alt="TYPICAL_CURRENCY_META[targetId].name"
              class="size-5 object-contain"
            >
          </span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>
