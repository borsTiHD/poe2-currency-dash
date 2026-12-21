<script setup lang="ts">
import type { GggExchangeLeagueState, GggExchangeStatus } from '~~/shared/types/poe'
import { formatBytes } from '~/utils/bytes'
import { formatRunDuration } from '~/utils/serverInfoStatus'

const props = defineProps<{
  status: GggExchangeStatus
  showSize?: boolean
}>()

const { t, locale } = useI18n()
const { formatDateTime } = useLocalDateTime()

const STATE_COLORS: Record<GggExchangeLeagueState, 'success' | 'warning' | 'neutral'> = {
  missing: 'neutral',
  loading: 'warning',
  complete: 'success'
}

function formatHour(ts: number | null): string {
  if (ts === null) return '–'
  return formatDateTime(ts, { dateStyle: 'short', timeStyle: 'short' })
}

const running = computed(() => {
  const run = props.status.running
  if (!run) return null
  if (run.phase === 'searching') return { text: t('serverInfo.ggg.runningSearch'), share: null }
  return {
    text: t('serverInfo.ggg.runningLoad', {
      hour: formatHour(run.currentHour),
      done: run.fetchedHours,
      total: run.plannedHours
    }),
    share: run.plannedHours > 0 ? Math.min(100, run.fetchedHours / run.plannedHours * 100) : null
  }
})

const leagues = computed(() => props.status.leagues.map((league) => {
  const share = league.expectedHours ? Math.min(100, league.hours / league.expectedHours * 100) : 0
  return {
    ...league,
    color: STATE_COLORS[league.state],
    stateLabel: t(`serverInfo.ggg.state.${league.state}`),
    share,
    progressLabel: league.expectedHours
      ? t('serverInfo.ggg.progress', {
          done: league.hours.toLocaleString(locale.value),
          total: league.expectedHours.toLocaleString(locale.value),
          percent: Math.floor(share)
        })
      : '',
    range: league.firstHour === null ? '–' : `${formatHour(league.firstHour)} – ${formatHour(league.lastHour)}`,
    remaining: league.estimatedRemainingMs !== null ? t('serverInfo.ggg.remaining', { duration: formatRunDuration(league.estimatedRemainingMs) }) : '',
    size: league.bytes > 0 ? formatBytes(league.bytes, locale.value) : '',
    projected: league.projectedBytes !== null ? formatBytes(league.projectedBytes, locale.value) : ''
  }
}))
</script>

<template>
  <div class="space-y-3">
    <div
      v-if="running"
      class="space-y-1.5 border border-warning/30 bg-warning/5 px-3 py-2"
    >
      <p class="flex items-center gap-2 text-xs font-medium text-highlighted">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-3.5 shrink-0 animate-spin text-warning"
        />
        {{ running.text }}
      </p>
      <UProgress
        v-if="running.share !== null"
        :model-value="running.share"
        color="warning"
        size="xs"
      />
    </div>

    <div
      v-for="league in leagues"
      :key="league.league"
      class="space-y-2 border border-default px-3 py-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="min-w-0 truncate text-sm font-medium text-highlighted">
          {{ league.league }}
        </p>
        <UBadge
          :color="league.color"
          variant="subtle"
          size="sm"
        >
          {{ league.stateLabel }}
        </UBadge>
      </div>
      <template v-if="league.state !== 'missing'">
        <div class="space-y-1">
          <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
            <span class="text-muted tabular-nums">{{ league.progressLabel }}</span>
            <span
              v-if="league.state === 'loading' && league.remaining"
              class="text-muted tabular-nums"
            >{{ league.remaining }}</span>
          </div>
          <UProgress
            :model-value="league.share"
            :color="league.state === 'complete' ? 'success' : 'warning'"
            size="xs"
          />
        </div>
        <p class="text-xs text-muted tabular-nums">
          {{ league.range }}
          <template v-if="league.lastPairCount !== null">
            · {{ t('serverInfo.ggg.leaguePairs', { count: league.lastPairCount.toLocaleString(locale) }) }}
          </template>
        </p>
        <p
          v-if="showSize && league.size"
          class="text-xs text-muted tabular-nums"
        >
          {{ t('serverInfo.ggg.size', { size: league.size }) }}
          <template v-if="league.projected">
            · {{ t('serverInfo.ggg.projected', { size: league.projected, days: status.retentionDays }) }}
          </template>
        </p>
      </template>
    </div>

    <p
      v-if="!leagues.length"
      class="border border-dashed border-default px-3 py-4 text-center text-xs text-muted"
    >
      {{ status.enabled ? t('serverInfo.ggg.empty') : t('serverInfo.ggg.disabledHint') }}
    </p>
  </div>
</template>
