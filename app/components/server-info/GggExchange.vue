<script setup lang="ts">
import type { GggExchangeStatus } from '~~/shared/types/poe'
import { formatBytes } from '~/utils/bytes'

const props = defineProps<{
  status: GggExchangeStatus
}>()

const { t, locale } = useI18n()
const { formatDateTime } = useLocalDateTime()

const totalSize = computed(() => formatBytes(props.status.totalBytes, locale.value))
const gapFill = computed(() => t(`serverInfo.ggg.gapFillState.${props.status.gapFill.state}`, {
  count: props.status.gapFill.snapshots.toLocaleString(locale.value)
}))
const prices = computed(() => t(`serverInfo.ggg.pricesState.${props.status.prices.state}`, { count: props.status.prices.categories }))
const latestHour = computed(() => formatDateTime(props.status.latestPublishedHour, { dateStyle: 'short', timeStyle: 'short' }))
</script>

<template>
  <LayoutPanel
    :title="t('serverInfo.ggg.title')"
    :subtitle="t('serverInfo.ggg.subtitle')"
    hint-subtitle
  >
    <div class="p-4 sm:p-5 space-y-4">
      <dl class="divide-y divide-default text-sm">
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.status') }}
          </dt>
          <dd>
            <UBadge
              :color="status.enabled ? 'success' : 'neutral'"
              variant="subtle"
              size="sm"
            >
              {{ status.enabled ? t('serverInfo.ggg.enabled') : t('serverInfo.ggg.disabled') }}
            </UBadge>
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.dataSize') }}
          </dt>
          <dd class="font-medium text-highlighted tabular-nums">
            {{ totalSize }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.pairsMode') }}
          </dt>
          <dd class="font-medium text-highlighted text-right">
            {{ t(`serverInfo.ggg.pairs.${status.pairsMode}`) }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.backfill') }}
          </dt>
          <dd class="font-medium text-highlighted text-right">
            {{ status.backfill ? t('serverInfo.ggg.backfillOn') : t('serverInfo.ggg.backfillOff') }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.prices') }}
          </dt>
          <dd class="font-medium text-highlighted text-right">
            {{ prices }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.gapFill') }}
          </dt>
          <dd class="font-medium text-highlighted text-right">
            {{ gapFill }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.latestHour') }}
          </dt>
          <dd class="font-medium text-highlighted tabular-nums">
            {{ latestHour }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.items') }}
          </dt>
          <dd class="font-medium text-highlighted tabular-nums">
            {{ status.items.toLocaleString(locale) }}
          </dd>
        </div>
      </dl>
      <p class="layout-hint text-xs text-muted">
        {{ t('serverInfo.ggg.sizeNote') }}
      </p>
      <UButton
        v-if="status.enabled"
        to="/arbitrage"
        color="neutral"
        variant="soft"
        size="sm"
        icon="i-lucide-flask-conical"
      >
        {{ t('serverInfo.ggg.arbitrageLink') }}
      </UButton>
      <ServerInfoGggExchangeProgress
        :status="status"
        show-size
      />
      <ServerInfoGggItemCoverage
        v-if="status.enabled && status.coverage.length"
        :coverage="status.coverage"
      />
    </div>
  </LayoutPanel>
</template>
