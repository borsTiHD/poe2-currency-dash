<script setup lang="ts">
import type { PriceCheckSearch } from '~/utils/priceCheck'
import { buildTradeSearchBody } from '~~/shared/utils/tradeQuery'
import {
  normalizeTradeSearchForm,
  parseTradeSearchRouteQuery,
  tradeSearchOptionalNumber,
  tradeSearchToUrlQuery,
  type TradeSearchFormState,
  type TradeSearchRarity
} from '~/utils/tradeSearchForm'

const props = defineProps<{ league: string }>()
const search = defineModel<PriceCheckSearch | null>('search', { required: true })

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const initial = parseTradeSearchRouteQuery(route.query)
const baseType = ref(initial.baseType)
const name = ref(initial.name)
const rarity = ref<TradeSearchRarity>(initial.rarity)
const minItemLevel = ref(initial.minItemLevel)
const minQuality = ref(initial.minQuality)
const lastSyncedKey = ref('')
let syncTimer: ReturnType<typeof setTimeout> | null = null

const rarityOptions = computed(() => (['normal', 'any', 'magic', 'rare', 'unique'] as const)
  .map(value => ({ label: t(`tradeSearch.rarities.${value}`), value })))

const state = computed<TradeSearchFormState>(() => normalizeTradeSearchForm({
  league: props.league,
  baseType: baseType.value,
  name: name.value,
  rarity: rarity.value,
  minItemLevel: minItemLevel.value,
  minQuality: minQuality.value
}))

watchEffect(() => {
  const form = state.value
  if (!form.baseType && !form.name) {
    search.value = null
    return
  }
  const criteria = {
    baseType: form.baseType || undefined,
    name: form.name || undefined,
    rarity: form.rarity,
    minItemLevel: tradeSearchOptionalNumber(form.minItemLevel),
    minQuality: tradeSearchOptionalNumber(form.minQuality)
  }
  search.value = {
    title: form.name || form.baseType,
    query: buildTradeSearchBody(criteria).query as Record<string, unknown>,
    criteria
  }
})

// Links with search criteria stay shareable.
watch(state, (form) => {
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    lastSyncedKey.value = JSON.stringify(form)
    if (JSON.stringify(parseTradeSearchRouteQuery(route.query)) === lastSyncedKey.value) return
    void router.replace({ query: tradeSearchToUrlQuery(form) })
  }, 120)
})

watch(() => route.query, (query) => {
  const form = parseTradeSearchRouteQuery(query)
  if (route.path !== '/price-check' || JSON.stringify(form) === lastSyncedKey.value) return
  baseType.value = form.baseType
  name.value = form.name
  rarity.value = form.rarity
  minItemLevel.value = form.minItemLevel
  minQuality.value = form.minQuality
})

onBeforeUnmount(() => {
  if (syncTimer) clearTimeout(syncTimer)
  search.value = null
})
</script>

<template>
  <div class="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
    <UFormField :label="t('tradeSearch.baseType')">
      <UInput
        v-model="baseType"
        :placeholder="t('tradeSearch.baseTypePlaceholder')"
        class="w-full"
      />
    </UFormField>
    <UFormField :label="t('tradeSearch.itemName')">
      <UInput
        v-model="name"
        :placeholder="t('tradeSearch.itemNamePlaceholder')"
        class="w-full"
      />
    </UFormField>
    <UFormField :label="t('tradeSearch.rarity')">
      <USelect
        v-model="rarity"
        :items="rarityOptions"
        value-key="value"
        label-key="label"
        class="w-full"
      />
    </UFormField>
    <div class="grid grid-cols-2 gap-4">
      <UFormField :label="t('tradeSearch.minIlvl')">
        <UInput
          v-model="minItemLevel"
          type="number"
          min="0"
          max="100"
          placeholder="0"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="t('tradeSearch.minQuality')">
        <UInput
          v-model="minQuality"
          type="number"
          min="0"
          max="100"
          placeholder="0"
          class="w-full"
        />
      </UFormField>
    </div>
  </div>
</template>
