<script setup lang="ts">
import type { ServerInfoResponse, TrackedItemProfile } from '~~/shared/types/poe'
import { formatSnapshotIntervalLabel } from '~~/shared/types/constants'

const { t } = useI18n()
const { data: info, pending, error } = useFetch<ServerInfoResponse>('/api/server-info', {
  key: 'server-info'
})

const snapshotInterval = computed(() =>
  formatSnapshotIntervalLabel(info.value?.snapshots.intervalMinutes ?? 60)
)
const trackedInterval = computed(() =>
  formatSnapshotIntervalLabel(info.value?.trackedItems.intervalMinutes ?? 120)
)
const snapshotTypes = computed(() =>
  (info.value?.snapshots.types ?? []).map(type => t(`categories.${type}`)).join(', ')
)
const snapshotLeagues = computed(() => {
  const leagues = info.value?.snapshots.leagues ?? []
  return leagues.length ? leagues.join(', ') : t('serverInfo.autoLeague')
})

function trackedProfileLabel(profile: TrackedItemProfile): string {
  return profile.label?.trim()
    || (profile.name && profile.baseType ? `${profile.name} (${profile.baseType})` : profile.name ?? profile.baseType ?? profile.id)
}

function trackedProfileRarity(profile: TrackedItemProfile): string {
  const rarity = profile.rarity ?? (profile.name ? 'unique' : 'normal')
  return t(`tradeSearch.rarities.${rarity}`)
}

function trackedItemLink(profile: TrackedItemProfile) {
  return {
    path: `/currency/${encodeURIComponent(profile.id)}`,
    query: { type: 'TrackedItems' }
  }
}

useSeoMeta({
  title: () => t('serverInfo.title'),
  description: () => t('serverInfo.subtitle')
})
</script>

<template>
  <UContainer class="py-6 sm:py-8 lg:py-10">
    <div class="space-y-6 lg:space-y-8">
      <section class="space-y-2 max-w-2xl">
        <h1 class="text-3xl sm:text-4xl font-semibold tracking-tight text-highlighted">
          {{ t('serverInfo.title') }}
        </h1>
        <p class="text-sm sm:text-[15px] leading-6 text-muted">
          {{ t('serverInfo.subtitle') }}
        </p>
      </section>

      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('serverInfo.loadErrorTitle')"
        :description="t('serverInfo.loadErrorDescription')"
        class="rounded-xl"
      />

      <div
        v-else-if="pending && !info"
        class="flex items-center justify-center gap-2 rounded-xl border border-default bg-elevated/60 py-14 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        {{ t('serverInfo.loading') }}
      </div>

      <template v-else-if="info">
        <div class="grid gap-4 lg:grid-cols-2">
          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
              body: 'p-4 sm:p-5 space-y-4'
            }"
          >
            <template #header>
              <div class="space-y-1">
                <h2 class="text-base font-semibold text-highlighted">
                  {{ t('serverInfo.snapshotTitle') }}
                </h2>
                <p class="text-xs text-muted">
                  {{ t('serverInfo.snapshotSubtitle') }}
                </p>
              </div>
            </template>

            <dl class="divide-y divide-default/70 text-sm">
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.provider') }}
                </dt>
                <dd class="font-medium text-highlighted">
                  {{ info.provider }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.interval') }}
                </dt>
                <dd class="font-medium text-highlighted tabular-nums">
                  {{ snapshotInterval }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2">
                <dt class="text-muted">
                  {{ t('serverInfo.retention') }}
                </dt>
                <dd class="font-medium text-highlighted tabular-nums">
                  {{ t('serverInfo.retentionValue', { count: info.snapshots.retentionDays }) }}
                </dd>
              </div>
              <div class="flex items-start justify-between gap-4 py-2">
                <dt class="text-muted shrink-0">
                  {{ t('serverInfo.leagues') }}
                </dt>
                <dd class="font-medium text-highlighted text-right">
                  {{ snapshotLeagues }}
                </dd>
              </div>
              <div class="flex items-start justify-between gap-4 py-2">
                <dt class="text-muted shrink-0">
                  {{ t('serverInfo.types') }}
                </dt>
                <dd class="font-medium text-highlighted text-right">
                  {{ snapshotTypes }}
                </dd>
              </div>
            </dl>

            <p class="text-xs text-muted">
              {{ t('serverInfo.snapshotNote') }}
            </p>
          </UCard>

          <UCard
            :ui="{
              root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
              header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
              body: 'p-4 sm:p-5 space-y-3'
            }"
          >
            <template #header>
              <div class="space-y-1">
                <h2 class="text-base font-semibold text-highlighted">
                  {{ t('serverInfo.featuresTitle') }}
                </h2>
              </div>
            </template>

            <dl class="divide-y divide-default/70 text-sm">
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.appVersion') }}
                </dt>
                <dd class="font-mono text-xs font-medium text-highlighted">
                  v{{ info.version }}
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.demo') }}
                </dt>
                <dd>
                  <UBadge
                    :color="info.demoEnabled ? 'success' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ info.demoEnabled ? t('serverInfo.enabled') : t('serverInfo.disabled') }}
                  </UBadge>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.tradeScheduler') }}
                </dt>
                <dd>
                  <UBadge
                    :color="info.tradeEnabled ? 'success' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ info.tradeEnabled ? t('serverInfo.enabled') : t('serverInfo.disabled') }}
                  </UBadge>
                </dd>
              </div>
              <div class="flex items-center justify-between gap-4 py-2.5">
                <dt class="text-muted">
                  {{ t('serverInfo.tradeSearch') }}
                </dt>
                <dd>
                  <UBadge
                    :color="info.tradeSearchEnabled ? 'success' : 'neutral'"
                    variant="subtle"
                    size="sm"
                  >
                    {{ info.tradeSearchEnabled ? t('serverInfo.enabled') : t('serverInfo.disabled') }}
                  </UBadge>
                </dd>
              </div>
            </dl>
          </UCard>
        </div>

        <UCard
          :ui="{
            root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
            header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
            body: 'p-4 sm:p-5 space-y-4'
          }"
        >
          <template #header>
            <div class="space-y-1">
              <h2 class="text-base font-semibold text-highlighted">
                {{ t('serverInfo.trackedTitle') }}
              </h2>
              <p class="text-xs text-muted">
                {{ t('serverInfo.trackedSubtitle') }}
              </p>
            </div>
          </template>

          <div class="grid gap-2 text-xs sm:grid-cols-2">
            <p class="text-muted">
              {{ t('serverInfo.trackedInterval') }}:
              <span class="font-medium text-highlighted tabular-nums">{{ trackedInterval }}</span>
            </p>
            <p class="text-muted sm:text-right">
              {{ t('serverInfo.trackedConfig') }}:
              <span class="font-mono text-dimmed break-all">{{ info.trackedItems.configPath }}</span>
            </p>
          </div>

          <UAlert
            v-if="!info.tradeEnabled"
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :description="t('serverInfo.trackedDisabled')"
            class="rounded-lg"
          />

          <UAlert
            v-else-if="!info.trackedItems.items.length"
            color="neutral"
            variant="subtle"
            icon="i-lucide-info"
            :description="t('serverInfo.trackedEmpty')"
            class="rounded-lg"
          />

          <div
            v-else
            class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          >
            <div
              v-for="item in info.trackedItems.items"
              :key="item.id"
              class="flex flex-col gap-2 rounded-lg border border-default/70 bg-default/30 p-3"
            >
              <div class="min-w-0 space-y-1">
                <p class="truncate text-sm font-medium text-highlighted">
                  {{ trackedProfileLabel(item) }}
                </p>
                <p class="truncate font-mono text-[11px] text-dimmed">
                  {{ t('serverInfo.trackedId', { id: item.id }) }}
                </p>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <UBadge
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ trackedProfileRarity(item) }}
                </UBadge>
                <UBadge
                  v-if="item.minItemLevel !== undefined"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ t('serverInfo.trackedLevel', { value: item.minItemLevel }) }}
                </UBadge>
                <UBadge
                  v-if="item.minQuality !== undefined && item.minQuality > 0"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ t('serverInfo.trackedQuality', { value: item.minQuality }) }}
                </UBadge>
                <UBadge
                  v-if="item.corrupted === true"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                >
                  {{ t('serverInfo.trackedCorrupted') }}
                </UBadge>
              </div>
              <UButton
                :to="trackedItemLink(item)"
                color="neutral"
                variant="outline"
                size="xs"
                icon="i-lucide-chart-candlestick"
                class="mt-auto self-start cursor-pointer"
              >
                {{ t('serverInfo.trackedViewHistory') }}
              </UButton>
            </div>
          </div>
        </UCard>
      </template>
    </div>
  </UContainer>
</template>
