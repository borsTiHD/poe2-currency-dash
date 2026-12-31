<script setup lang="ts">
import { DATA_INFO_NAV_LINK } from '~/utils/navigation'

const { t } = useI18n()
const demoBuild = useDemoBuild()
const {
  league,
  leaguesQuery,
  leagueOptions,
  settings,
  showFilters,
  data,
  loading,
  failed,
  lastRates,
  rows,
  issues,
  implausibleCount,
  implausibleReasons,
  notableCount,
  windowLabel,
  latestLabel,
  mainRatesLabel,
  statusText
} = useArbitragePage()

useSeoMeta({
  title: () => t('meta.arbitrageTitle'),
  description: () => t('meta.arbitrageDescription')
})
</script>

<template>
  <div>
    <LayoutPageHeader
      :title="t('arbitrage.title')"
      :subtitle="t('arbitrage.subtitle')"
      fixed-subtitle
      content-class="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 py-6"
    >
      <template #badge>
        <UBadge
          color="warning"
          variant="subtle"
          icon="i-lucide-flask-conical"
        >
          {{ t('arbitrage.experimental') }}
        </UBadge>
      </template>
      <FilterLeague
        v-model="league"
        class="w-full sm:w-72"
        :options="leagueOptions"
        :loading="leaguesQuery.isLoading.value"
      />
    </LayoutPageHeader>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <UAlert
        v-if="demoBuild"
        color="warning"
        variant="subtle"
        icon="i-lucide-flask-conical"
        :title="t('demoBuild.arbitrageTitle')"
        :description="t('demoBuild.arbitrageDescription')"
      />
      <LayoutPanel
        v-if="statusText"
        class="px-4 py-6 text-center text-sm text-muted"
      >
        {{ statusText }}
      </LayoutPanel>

      <template v-else>
        <ArbitrageMainCycle
          v-model:exact="settings.showExact"
          :rates="lastRates"
          :window-label="mainRatesLabel"
        />

        <ArbitrageHowTo
          :base="settings.base"
          :window-hours="settings.window"
        />

        <ArbitrageFilters
          v-model="settings"
          v-model:expanded="showFilters"
        />

        <LayoutPanel header-class="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
          <template #header>
            <ArbitrageTableTools
              v-model="settings"
              :shown="rows.length"
              :total="data?.rows.length ?? 0"
              :notable="notableCount"
              :window-label="windowLabel"
              :latest-label="data ? latestLabel : undefined"
            />
          </template>
          <ArbitrageImplausibleNotice
            v-if="implausibleCount"
            v-model:hidden="settings.plausibleOnly"
            :count="implausibleCount"
            :reasons="implausibleReasons"
          />
          <ArbitrageLoopTable
            v-model:settings="settings"
            :rows="rows"
            :data="data"
            :issues="issues"
            :league="league"
            :loading="loading"
            :failed="failed"
          />
        </LayoutPanel>

        <p class="layout-hint max-w-4xl text-xs leading-5 text-muted">
          {{ t('arbitrage.converted') }}
          <NuxtLink
            :to="`${DATA_INFO_NAV_LINK.to}#converted`"
            class="underline underline-offset-4 hover:text-highlighted"
          >{{ t('conversion.more') }}</NuxtLink>
        </p>

        <details class="layout-hint text-xs leading-5 text-dimmed">
          <summary class="cursor-pointer text-muted">
            {{ t('arbitrage.methodTitle') }}
          </summary>
          <p class="mt-2">
            {{ t('arbitrage.method') }}
          </p>
        </details>
      </template>
    </UContainer>
  </div>
</template>
