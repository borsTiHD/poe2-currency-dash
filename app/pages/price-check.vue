<script setup lang="ts">
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useLeagues } from '~/composables/usePoeApi'
import type { PriceCheckSearch } from '~/utils/priceCheck'
import { compareText } from '~/utils/sort'
import { parseTradeSearchRouteQuery } from '~/utils/tradeSearchForm'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const queryLeague = computed(() => typeof route.query.league === 'string' ? route.query.league.trim() : '')
const { league, settingsLoaded, typicalTargetId } = useDashboardSettings({ leagueOverride: queryLeague.value })
const leaguesQuery = useLeagues()

const leagueOptions = computed(() =>
  (leaguesQuery.data.value ?? [])
    .map(l => ({
      label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name,
      value: l.name
    }))
    .sort((a, b) => compareText(a.value, b.value))
)

const currentLeague = computed(() => {
  const leagues = leaguesQuery.data.value ?? []
  const current = leagues.filter(l => l.isCurrent)
  return current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0]
})

watch([settingsLoaded, queryLeague], ([loaded, linked]) => {
  if (loaded && linked) league.value = linked
}, { immediate: true })

watchEffect(() => {
  if (!settingsLoaded.value || queryLeague.value) return
  const leagues = leaguesQuery.data.value
  if (!leagues?.length) return
  if (league.value && leagues.some(l => l.name === league.value)) return
  const preferred = currentLeague.value
    ?? leagues.find(l => l.name.toLowerCase() === 'standard')
    ?? leagues[0]
  league.value = preferred?.name ?? ''
})

type SearchMode = 'item' | 'manual'

/** Shared links and older bookmarks carry the criteria of the form. */
function hasFormQuery(): boolean {
  const form = parseTradeSearchRouteQuery(route.query)
  return Boolean(form.baseType || form.name)
}

const search = shallowRef<PriceCheckSearch | null>(null)
const mode = ref<SearchMode>(hasFormQuery() ? 'manual' : 'item')
const modes = computed(() => [
  { value: 'item' as const, label: t('priceCheck.modes.item'), icon: 'i-lucide-clipboard-paste' },
  { value: 'manual' as const, label: t('priceCheck.modes.manual'), icon: 'i-lucide-keyboard' }
])

function setMode(next: SearchMode) {
  if (mode.value === next) return
  mode.value = next
  if (next === 'item' && Object.keys(route.query).length) void router.replace({ query: {} })
}

watch(() => route.query, () => {
  if (hasFormQuery()) mode.value = 'manual'
})

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

useSeoMeta({
  title: () => t('meta.priceCheckTitle'),
  description: () => t('meta.priceCheckDescription')
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="flex flex-col gap-5 py-6 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-2xl space-y-1.5">
          <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
            {{ t('priceCheck.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('priceCheck.subtitle') }}
          </p>
        </div>
        <div class="w-full lg:w-80">
          <label :class="fieldLabel">{{ t('priceCheck.league') }}</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesQuery.isLoading.value"
            :placeholder="t('priceCheck.selectLeague')"
            searchable
            class="w-full"
          />
        </div>
      </UContainer>
    </section>

    <UContainer class="py-6 lg:py-8">
      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
        <section class="min-w-0 border border-default bg-elevated">
          <div
            role="group"
            :aria-label="t('priceCheck.modes.label')"
            class="flex flex-wrap gap-2 border-b border-default px-4 py-3 sm:px-5"
          >
            <UButton
              v-for="entry in modes"
              :key="entry.value"
              :icon="entry.icon"
              :color="mode === entry.value ? 'primary' : 'neutral'"
              :variant="mode === entry.value ? 'subtle' : 'ghost'"
              :aria-pressed="mode === entry.value"
              size="sm"
              @click="setMode(entry.value)"
            >
              {{ entry.label }}
            </UButton>
          </div>
          <PriceCheckItemSearch
            v-if="mode === 'item'"
            v-model:search="search"
          />
          <PriceCheckManualSearch
            v-else
            v-model:search="search"
            :league="league"
          />
        </section>

        <div class="min-w-0 space-y-4 xl:sticky xl:top-24">
          <PriceCheckTradeLink
            :league="league"
            :search="search"
          />
          <PriceCheckKnownPrices
            :league="league"
            :search="search"
            :target-id="typicalTargetId"
          />
        </div>
      </div>
    </UContainer>
  </div>
</template>
