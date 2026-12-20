<script setup lang="ts">
import type { GggExchangeStatus } from '~~/shared/types/poe'

const props = defineProps<{
  status: GggExchangeStatus
}>()

const { t, locale } = useI18n()

function formatHour(ts: number | null): string {
  if (ts === null) return '–'
  return new Date(ts).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
}

const leagues = computed(() => props.status.leagues.map(league => ({
  ...league,
  range: league.firstHour === null ? '–' : `${formatHour(league.firstHour)} – ${formatHour(league.lastHour)}`,
  behindColor: league.behindHours === null || league.behindHours > 1 ? 'warning' as const : 'success' as const,
  behindLabel: league.behindHours === null
    ? t('serverInfo.ggg.noData')
    : league.behindHours <= 1 ? t('serverInfo.ggg.upToDate') : t('serverInfo.ggg.behind', { count: league.behindHours })
})))

const lastRun = computed(() => {
  const run = props.status.lastRun
  if (!run) return null
  return {
    time: formatHour(run.finishedAt),
    error: run.error ?? null,
    color: run.status === 'error' ? 'error' as const : run.status === 'success' ? 'success' as const : 'neutral' as const,
    label: t(`serverInfo.ggg.runStatus.${run.status}`)
  }
})
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="border-b border-default px-4 py-3 sm:px-5">
      <div class="space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('serverInfo.ggg.title') }}
        </h2>
        <p class="layout-hint text-xs text-muted">
          {{ t('serverInfo.ggg.subtitle') }}
        </p>
      </div>
    </header>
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
            {{ t('serverInfo.ggg.pairsMode') }}
          </dt>
          <dd class="font-medium text-highlighted">
            {{ t(`serverInfo.ggg.pairs.${status.pairsMode}`) }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.backfill') }}
          </dt>
          <dd class="font-medium text-highlighted">
            {{ status.backfill ? t('serverInfo.ggg.backfillOn') : t('serverInfo.ggg.backfillOff') }}
          </dd>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.ggg.latestHour') }}
          </dt>
          <dd class="font-medium text-highlighted tabular-nums">
            {{ formatHour(status.latestPublishedHour) }}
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
        <div
          v-if="lastRun"
          class="flex items-start justify-between gap-4 py-2"
        >
          <dt class="text-muted shrink-0">
            {{ t('serverInfo.ggg.lastRun') }}
          </dt>
          <dd class="text-right">
            <span class="inline-flex items-center gap-2">
              <span class="tabular-nums text-highlighted">{{ lastRun.time }}</span>
              <UBadge
                :color="lastRun.color"
                variant="subtle"
                size="sm"
              >
                {{ lastRun.label }}
              </UBadge>
            </span>
            <span
              v-if="lastRun.error"
              class="block text-xs text-error"
            >
              {{ lastRun.error }}
            </span>
          </dd>
        </div>
      </dl>
      <div
        v-if="leagues.length"
        class="space-y-2"
      >
        <h3 class="text-xs font-semibold tracking-wide text-muted uppercase">
          {{ t('serverInfo.ggg.leagues') }}
        </h3>
        <div
          v-for="league in leagues"
          :key="league.league"
          class="flex flex-wrap items-center justify-between gap-2 border border-default px-3 py-2 text-sm"
        >
          <div class="min-w-0">
            <p class="font-medium text-highlighted truncate">
              {{ league.league }}
            </p>
            <p class="text-xs text-muted tabular-nums">
              {{ t('serverInfo.ggg.leagueHours', { count: league.hours.toLocaleString(locale), range: league.range }) }}
              <template v-if="league.lastPairCount !== null">
                · {{ t('serverInfo.ggg.leaguePairs', { count: league.lastPairCount.toLocaleString(locale) }) }}
              </template>
            </p>
          </div>
          <UBadge
            :color="league.behindColor"
            variant="subtle"
            size="sm"
          >
            {{ league.behindLabel }}
          </UBadge>
        </div>
      </div>
      <p
        v-else
        class="text-sm text-muted"
      >
        {{ t('serverInfo.ggg.empty') }}
      </p>
    </div>
  </section>
</template>
