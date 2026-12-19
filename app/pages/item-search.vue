<script setup lang="ts">
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useLeagues } from '~/composables/usePoeApi'
import { compareText } from '~/utils/sort'

const { t } = useI18n()
const route = useRoute()
const queryLeague = computed(() => typeof route.query.league === 'string' ? route.query.league.trim() : '')
const { league, settingsLoaded, typicalTargetId } = useDashboardSettings({ leagueOverride: queryLeague.value })
const { tradeSearchEnabled, loaded: featuresLoaded } = useAppFeatures()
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

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

useSeoMeta({
  title: () => t('meta.itemSearchTitle'),
  description: () => t('meta.itemSearchDescription')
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
            {{ t('itemSearch.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('itemSearch.subtitle') }}
          </p>
        </div>
        <div
          v-if="!(featuresLoaded && !tradeSearchEnabled)"
          class="w-full lg:w-80"
        >
          <label :class="fieldLabel">{{ t('itemSearch.league') }}</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesQuery.isLoading.value"
            :placeholder="t('itemSearch.selectLeague')"
            searchable
            class="w-full"
          />
        </div>
      </UContainer>
    </section>

    <UContainer class="py-6 lg:py-8">
      <UAlert
        v-if="featuresLoaded && !tradeSearchEnabled"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :title="t('itemSearch.disabledTitle')"
        :description="t('itemSearch.disabledDescription')"
      />

      <DashboardTradeSearch
        v-else
        v-model:league="league"
        :preferred-currency-id="typicalTargetId"
      />
    </UContainer>
  </div>
</template>
