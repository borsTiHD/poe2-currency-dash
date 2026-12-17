<script setup lang="ts">
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useLeagues } from '~/composables/usePoeApi'
import { compareText } from '~/utils/sort'

const route = useRoute()
const queryLeague = computed(() => typeof route.query.league === 'string' ? route.query.league.trim() : '')
const { league, settingsLoaded } = useDashboardSettings({ leagueOverride: queryLeague.value })
const { tradeSearchEnabled, loaded: featuresLoaded } = useAppFeatures()
const leaguesQuery = useLeagues()

const leagueOptions = computed(() =>
  (leaguesQuery.data.value ?? [])
    .map(l => ({
      label: l.isCurrent ? `${l.name} (current)` : l.name,
      value: l.name
    }))
    .sort((a, b) => compareText(a.value, b.value))
)

const currentLeague = computed(() => {
  const leagues = leaguesQuery.data.value ?? []
  const current = leagues.filter(l => l.isCurrent)
  return current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0]
})

watchEffect(() => {
  if (import.meta.client && !settingsLoaded.value) return
  const linkedLeague = queryLeague.value
  if (linkedLeague) {
    if (league.value !== linkedLeague) league.value = linkedLeague
    return
  }
  const leagues = leaguesQuery.data.value
  if (!leagues?.length) return
  if (league.value && leagues.some(l => l.name === league.value)) return
  const preferred = currentLeague.value
    ?? leagues.find(l => l.name.toLowerCase() === 'standard')
    ?? leagues[0]
  league.value = preferred?.name ?? ''
})

useSeoMeta({
  title: 'Item search · PoE2 Currency Dashboard',
  description: 'Search Path of Exile 2 base items and other tradeable items via the GGG Trade API.'
})
</script>

<template>
  <UContainer class="py-6 sm:py-8 lg:py-10">
    <div class="space-y-6 lg:space-y-8">
      <section class="space-y-2 max-w-2xl">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight text-highlighted">
            Item search
          </h1>
          <UBadge
            color="primary"
            variant="subtle"
            size="sm"
            class="font-medium"
          >
            GGG Trade
          </UBadge>
        </div>
        <p class="text-sm sm:text-[15px] leading-6 text-muted">
          Price-check base items, uniques, or other tradeable items using the official Path of Exile 2 trade data.
        </p>
      </section>

      <UAlert
        v-if="featuresLoaded && !tradeSearchEnabled"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        title="Trade search is disabled"
        description="The free item search is disabled on this server. You can still use the tracked item categories in the market overview."
        class="rounded-xl"
      />

      <template v-else>
        <div class="max-w-sm space-y-1.5">
          <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">League</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesQuery.isLoading.value"
            placeholder="Select league"
            searchable
            class="w-full"
          />
        </div>

        <DashboardTradeSearch v-model:league="league" />
      </template>
    </div>
  </UContainer>
</template>
