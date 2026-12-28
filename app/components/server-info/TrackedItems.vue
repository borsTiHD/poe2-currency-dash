<script setup lang="ts">
import type { ServerInfoResponse, TrackedItemProfile } from '~~/shared/types/poe'
import { formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import { currencyDetailLink } from '~/utils/routes'
import { countTrackedFilters } from '~/utils/trackedItemForm'
import { defaultTrackedItemRarity, trackedItemLabel } from '~~/shared/utils/trackedItems'

const props = defineProps<{
  info: ServerInfoResponse
}>()

const { t } = useI18n()
const { isAdmin } = useAuthSession()
const info = computed(() => props.info)
const snapshotInterval = computed(() => formatSnapshotIntervalLabel(info.value.snapshots.intervalMinutes))
const trackedInterval = computed(() =>
  formatSnapshotIntervalLabel(info.value?.trackedItems.intervalMinutes ?? 120)
)
const trackedGridNote = computed(() => {
  if (!info.value) return ''
  const tradeMinutes = info.value.trackedItems.intervalMinutes
  const gridMinutes = info.value.snapshots.intervalMinutes
  const params = { tradeInterval: trackedInterval.value, interval: snapshotInterval.value }
  if (tradeMinutes > gridMinutes) return t('serverInfo.trackedGridGaps', params)
  if (tradeMinutes < gridMinutes) return t('serverInfo.trackedGridMerged', params)
  return t('serverInfo.trackedGridAligned', params)
})
function trackedProfileRarity(profile: TrackedItemProfile): string {
  const rarity = profile.rarity ?? defaultTrackedItemRarity(profile)
  return t(`tradeSearch.rarities.${rarity}`)
}

function trackedItemLink(profile: TrackedItemProfile) {
  return currencyDetailLink(profile.id, { type: 'TrackedItems' })
}
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-default px-4 py-3 sm:px-5">
      <div class="space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('serverInfo.trackedTitle') }}
        </h2>
        <p class="text-xs text-muted">
          {{ t('serverInfo.trackedSubtitle') }}
        </p>
      </div>
      <UButton
        v-if="isAdmin"
        to="/admin"
        color="neutral"
        variant="outline"
        size="xs"
        icon="i-lucide-pencil"
      >
        {{ t('admin.items.manage') }}
      </UButton>
    </header>
    <div class="p-4 sm:p-5 space-y-4">
      <div class="grid gap-2 text-xs sm:grid-cols-2">
        <div class="space-y-1">
          <p class="text-muted">
            {{ t('serverInfo.trackedInterval') }}:
            <span class="font-medium text-highlighted tabular-nums">{{ trackedInterval }}</span>
          </p>
          <p class="text-muted">
            {{ t('serverInfo.trackedGrid') }}:
            <span class="font-medium text-highlighted tabular-nums">{{ snapshotInterval }}</span>
          </p>
        </div>
        <p class="text-muted sm:text-right">
          {{ t('serverInfo.trackedConfig') }}:
          <span class="font-mono text-dimmed break-all">{{ info.trackedItems.configPath }}</span>
        </p>
      </div>

      <p
        v-if="info.tradeEnabled"
        class="text-xs leading-5 text-muted"
      >
        {{ trackedGridNote }}
        <span class="text-dimmed">{{ t('serverInfo.trackedGridEnv') }}</span>
      </p>

      <UAlert
        v-if="!info.tradeEnabled"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('serverInfo.trackedDisabled')"
      />

      <UAlert
        v-else-if="!info.trackedItems.items.length"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('serverInfo.trackedEmpty')"
      />

      <div
        v-else
        class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      >
        <div
          v-for="item in info.trackedItems.items"
          :key="item.id"
          class="flex flex-col gap-2 border border-default border-t-2 border-t-primary bg-default p-3"
        >
          <div class="min-w-0 space-y-1">
            <p class="truncate text-sm font-medium text-highlighted">
              {{ trackedItemLabel(item) }}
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
              v-if="countTrackedFilters(item)"
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ t('serverInfo.trackedFilters', { count: countTrackedFilters(item) }) }}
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
    </div>
  </section>
</template>
