<script setup lang="ts">
import { useMarketMap } from '~/composables/useMarketMap'
import { formatShortDateTime } from '~/utils/dateTime'

const { t, locale } = useI18n()

const {
  league,
  type,
  range,
  invertRate,
  typicalTargetId,
  sizeMode,
  sizeSource: sizeSourceModel,
  sizeSourceOptions,
  gggAvailable,
  data,
  changeCap,
  breadth,
  loading,
  error,
  externalSparkline,
  snapshotWindow,
  noSnapshotHistory,
  targetName,
  targetImage,
  leagueOptions,
  typeOptions,
  rangeOptions,
  sizeOptions,
  fetchedAt,
  primaryName,
  leaguesQuery,
  exchangeProvider,
  sourceName
} = useMarketMap()

const typeLabel = computed(() => t(`categories.${type.value}`))

const sizeSource = computed(() => {
  if (sizeMode.value === 'equal' || data.value.metric === 'none') return t('marketMap.sourceSizeEqual')
  if (data.value.metric === 'ggg') return t('marketMap.sourceSizeGgg')
  return data.value.metric === 'volume'
    ? t('marketMap.sourceSizeVolume', { provider: sourceName.value })
    : t('marketMap.sourceSizeListings')
})

function formatTime(ts: number): string {
  return formatShortDateTime(ts, locale.value)
}

const colorSource = computed(() => {
  if (externalSparkline.value) return t('marketMap.sourceColorExternal', { provider: exchangeProvider.value })
  const window = snapshotWindow.value
  return window
    ? t('marketMap.sourceColorSnapshots', { from: formatTime(window.from), to: formatTime(window.to) })
    : t('marketMap.sourceColorSnapshotsEmpty')
})

const unitLabel = computed(() => invertRate.value
  ? t('marketMap.unitInverted', { target: targetName.value })
  : t('marketMap.unit', { target: targetName.value }))

useSeoMeta({
  title: () => t('meta.marketMapTitle'),
  description: () => t('meta.marketMapDescription')
})
</script>

<template>
  <div>
    <LayoutPageHeader
      :title="t('marketMap.title')"
      :subtitle="t('marketMap.subtitle')"
    >
      <div class="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-[minmax(0,14rem)_minmax(0,14rem)_minmax(0,12rem)_auto_auto] xl:items-end">
        <FilterLeague
          v-model="league"
          :options="leagueOptions"
          :loading="leaguesQuery.isLoading.value"
        />
        <FilterField :label="t('marketMap.category')">
          <USelectMenu
            v-model="type"
            :items="typeOptions"
            value-key="value"
            label-key="label"
            class="w-full"
          />
        </FilterField>
        <FilterTarget v-model="typicalTargetId" />
        <FilterRange
          v-model="range"
          :options="rangeOptions"
        />
        <DashboardRateDirectionSwitch
          v-model="invertRate"
          class="pb-1.5"
          :target-name="targetName"
          :target-image="targetImage"
        />
      </div>
    </LayoutPageHeader>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <section class="border border-default bg-elevated">
        <header class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3 sm:px-5">
          <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
              {{ typeLabel }}
            </h2>
            <span
              v-if="data.items.length"
              class="text-xs text-dimmed"
            >{{ t('marketMap.itemCount', { count: data.items.length }) }}</span>
            <span
              v-if="data.items.length"
              class="text-xs tabular-nums"
            >
              <span class="text-success">▲ {{ breadth.up }}</span>
              <span class="ml-2 text-error">▼ {{ breadth.down }}</span>
              <span class="ml-2 text-muted">● {{ breadth.flat }}</span>
            </span>
          </div>
          <span class="min-w-0 truncate text-xs text-muted">{{ unitLabel }}</span>
          <div class="flex flex-wrap items-center gap-2 sm:ml-auto">
            <span class="text-xs text-muted">{{ t('marketMap.sizeLabel') }}</span>
            <USelect
              v-if="gggAvailable && sizeMode !== 'equal'"
              v-model="sizeSourceModel"
              :items="sizeSourceOptions"
              size="sm"
              class="w-44"
              :aria-label="t('marketMap.sourceLabel')"
            />
            <USelect
              v-model="sizeMode"
              :items="sizeOptions"
              size="sm"
              class="w-48"
              :aria-label="t('marketMap.sizeLabel')"
            />
          </div>
        </header>

        <div class="space-y-3 p-3 sm:p-4">
          <UAlert
            v-if="noSnapshotHistory"
            color="neutral"
            variant="subtle"
            icon="i-lucide-database"
            :title="t('marketMap.noSnapshotsTitle')"
            :description="t('marketMap.noSnapshotsDescription')"
          />

          <USkeleton
            v-if="loading && !data.items.length"
            class="h-[520px] w-full"
          />
          <div
            v-else-if="error && !data.items.length"
            class="mx-auto max-w-md space-y-2 px-4 py-14 text-center"
          >
            <UIcon
              name="i-lucide-cloud-off"
              class="size-6 text-dimmed"
            />
            <p class="text-sm text-muted">
              {{ t('errors.loadFailed') }}
            </p>
          </div>
          <div
            v-else-if="!data.items.length"
            class="mx-auto max-w-md px-4 py-14 text-center text-sm text-muted"
          >
            {{ t('marketMap.empty') }}
          </div>
          <DashboardMarketMap
            v-else
            :items="data.items"
            :metric="data.metric"
            :size-mode="sizeMode"
            :change-cap="changeCap"
            :invert="invertRate"
            :target-name="targetName"
            :primary-name="primaryName"
            :league="league"
            :type="type"
            :target="typicalTargetId"
            :range="range"
          />

          <div class="layout-hint space-y-0.5 text-[11px] leading-5 text-dimmed">
            <p>{{ sizeSource }}</p>
            <p>{{ colorSource }}</p>
            <p v-if="fetchedAt">
              {{ t('marketMap.fetchedAt', { time: fetchedAt }) }}
            </p>
          </div>
        </div>
      </section>
    </UContainer>
  </div>
</template>
