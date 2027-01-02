<script setup lang="ts">
import type { ServerInfoResponse, UpdateState, UpdateStatusResponse } from '~~/shared/types/poe'
import type { ServerRateLimitsState } from '~/composables/useServerRateLimits'
import { formatBytes } from '~/utils/bytes'
import { formatCountdown } from '~/utils/countdown'
import { rateDatabaseSize } from '~~/shared/utils/databaseSizeRating'
import {
  HEALTH_COLORS,
  HEALTH_ICONS,
  alertsHealth,
  databaseHealth,
  rateLimitHealth,
  schedulerHealth,
  scheduleState,
  schedulerRunHealth,
  summarizeAlerts,
  type ScheduleState,
  type ServerHealth,
  type ServerInfoTab
} from '~/utils/serverInfoStatus'

const props = defineProps<{
  info: ServerInfoResponse
  rateLimits: ServerRateLimitsState
  /** Null while it is loading. */
  update: UpdateStatusResponse | null
  nowMs: number | null
}>()

const emit = defineEmits<{
  select: [tab: ServerInfoTab]
}>()

const { t, locale } = useI18n()
const { formatDateTime } = useLocalDateTime()
const info = computed(() => props.info)
const { data: rateLimitData, serverNow, remaining } = props.rateLimits

interface StatusTile {
  tab: ServerInfoTab
  title: string
  icon: string
  health: ServerHealth
  value: string
  details: string[]
  schedule?: ScheduleState | null
}

const databaseLabel = computed(() => {
  const dialect = info.value.database
  if (dialect === 'postgres') return t('serverInfo.databasePostgres')
  if (dialect === 'sqlite') return t('serverInfo.databaseSqlite')
  return t('serverInfo.databaseUnknown')
})

function healthLabel(health: ServerHealth): string {
  return t(`serverInfo.overview.health.${health}`)
}

function relativeTime(ts: number | null | undefined): string {
  if (!ts) return '—'
  const now = props.nowMs ?? info.value.serverTime
  const minutes = Math.round((now - ts) / 60_000)
  if (minutes < 1) return t('serverInfo.overview.justNow')
  if (minutes < 120) return t('serverInfo.overview.minutesAgo', { count: minutes })
  return formatDateTime(ts)
}

const schedulerTile = computed<StatusTile>(() => {
  const run = info.value.diagnostics.exchange
  const retries = info.value.diagnostics.retryQueue.exchange.length + info.value.diagnostics.retryQueue.trade.length
  const details: string[] = []
  if (run) {
    const ok = run.results.filter(result => result.ok).length
    details.push(t('serverInfo.overview.lastRun', { time: relativeTime(run.finishedAt) }) + (run.results.length ? ` · ${ok}/${run.results.length}` : ''))
  }
  if (retries) details.push(t('serverInfo.overview.retries', { count: retries }))
  return {
    tab: 'scheduler',
    title: t('serverInfo.tabs.scheduler'),
    icon: 'i-lucide-calendar-clock',
    health: schedulerHealth(info.value),
    value: run ? t(`serverInfo.diagnostics.status.${run.status}`) : t('serverInfo.overview.noRun'),
    details,
    schedule: scheduleState(info.value.nextRuns.exchange, info.value.snapshots.intervalMinutes, props.nowMs)
  }
})

const rateLimitTile = computed<StatusTile>(() => {
  const status = rateLimitData.value
  const health = rateLimitHealth(status, serverNow.value)
  const details: string[] = []
  let value = t('serverInfo.overview.loading')
  if (status) {
    const blockedUntil = Math.max(
      0,
      ...status.upstream.hosts.map(host => remaining(host.cooldownUntil)),
      status.trade.enabled ? remaining(status.trade.cooldownUntil) : 0
    )
    value = health === 'error'
      ? `${t('serverInfo.rateLimits.status.blocked')} · ${formatCountdown(blockedUntil)}`
      : health === 'warning' ? t('serverInfo.rateLimits.status.busy') : t('serverInfo.rateLimits.status.free')
    const requests = status.activity.buckets.reduce((sum, bucket) => sum + bucket.scheduler + bucket.interactive + bucket.trade, 0)
    const problems = status.activity.buckets.reduce((sum, bucket) => sum + bucket.rejected + bucket.rateLimited, 0)
    details.push(t('serverInfo.overview.requestsLastHour', { count: requests }))
    if (problems) details.push(t('serverInfo.overview.problemsLastHour', { count: problems }))
  }
  return { tab: 'rate-limits', title: t('serverInfo.tabs.rate-limits'), icon: 'i-lucide-gauge', health, value, details }
})

const databaseTile = computed<StatusTile>(() => {
  const size = info.value.databaseSize
  const dialect = info.value.database
  const details: string[] = [databaseLabel.value]
  let value = '—'
  if (size && dialect) {
    const rating = rateDatabaseSize(dialect, size)
    value = `${formatBytes(size.totalBytes, locale.value)} · ${t(`serverInfo.databaseSizeLevels.${rating.level}`)}`
    if (rating.projectedBytes !== null) details.push(t('serverInfo.overview.projected', { size: formatBytes(rating.projectedBytes, locale.value), days: size.retentionDays }))
  }
  return { tab: 'data', title: t('serverInfo.tabs.data'), icon: 'i-lucide-database', health: databaseHealth(dialect, size), value, details }
})

const trackedTile = computed<StatusTile | null>(() => {
  if (!info.value.tradeEnabled) return null
  const run = info.value.diagnostics.trade
  const details: string[] = []
  if (run) details.push(t('serverInfo.overview.lastRun', { time: relativeTime(run.finishedAt) }))
  return {
    tab: 'tracked',
    title: t('serverInfo.tabs.tracked'),
    icon: 'i-lucide-crosshair',
    health: schedulerRunHealth(run, info.value.diagnostics.retryQueue.trade.length),
    value: t('serverInfo.overview.trackedCount', { count: info.value.trackedItems.items.length }),
    details,
    schedule: scheduleState(info.value.nextRuns.trade, info.value.trackedItems.intervalMinutes, props.nowMs)
  }
})

const alertsTile = computed<StatusTile | null>(() => {
  if (!info.value.alerts.enabled) return null
  const summary = summarizeAlerts(info.value.alerts)
  const details = [t('serverInfo.overview.alertsActive', { count: summary.active })]
  if (summary.deliveryErrors) details.push(t('serverInfo.overview.alertsErrors', { count: summary.deliveryErrors }))
  return {
    tab: 'alerts',
    title: t('serverInfo.tabs.alerts'),
    icon: 'i-lucide-bell-ring',
    health: alertsHealth(info.value.alerts),
    value: t('serverInfo.overview.alertRules', { count: summary.rules }),
    details
  }
})

const tiles = computed(() => [schedulerTile.value, rateLimitTile.value, databaseTile.value, trackedTile.value, alertsTile.value]
  .filter((tile): tile is StatusTile => tile !== null))

const UPDATE_COLORS: Record<UpdateState, 'success' | 'warning' | 'neutral'> = {
  current: 'success',
  outdated: 'warning',
  unknown: 'neutral',
  off: 'neutral'
}

const repositoryUrl = useRuntimeConfig().public.repositoryUrl

const updateNotice = computed(() => {
  const release = props.update?.state === 'outdated' ? props.update.latest : null
  if (!release) return null
  const versions = { version: release.version, current: info.value.version }
  return {
    title: t('serverInfo.update.title', versions),
    description: release.publishedAt === null
      ? t('serverInfo.update.description', versions)
      : t('serverInfo.update.descriptionDated', { ...versions, date: formatDateTime(release.publishedAt, { dateStyle: 'medium' }) }),
    actions: [
      { label: t('serverInfo.update.releaseNotes'), icon: 'i-lucide-external-link', to: release.url, target: '_blank' },
      ...(repositoryUrl
        ? [{ label: t('serverInfo.update.howTo'), icon: 'i-lucide-book-open', color: 'neutral' as const, variant: 'subtle' as const, to: `${repositoryUrl}/blob/main/docs/deployment.md#updates`, target: '_blank' }]
        : [])
    ]
  }
})

const healthBorder: Record<ServerHealth, string> = {
  ok: 'border-t-success',
  warning: 'border-t-warning',
  error: 'border-t-error',
  idle: 'border-t-accented'
}
</script>

<template>
  <div class="space-y-6">
    <UAlert
      v-if="updateNotice"
      color="info"
      variant="subtle"
      icon="i-lucide-circle-arrow-up"
      :title="updateNotice.title"
      :description="updateNotice.description"
      :actions="updateNotice.actions"
    />

    <UAlert
      v-if="info.contact !== 'set'"
      color="warning"
      variant="subtle"
      icon="i-lucide-at-sign"
      :title="t(`serverInfo.contact.${info.contact}Title`)"
      :description="t(`serverInfo.contact.${info.contact}Description`)"
    />

    <section :aria-label="t('serverInfo.overview.statusTitle')">
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <button
          v-for="tile in tiles"
          :key="tile.tab"
          type="button"
          class="group flex cursor-pointer flex-col gap-2 border border-t-2 border-default bg-elevated p-4 text-left transition-colors hover:bg-accented/40 focus-visible:outline-2 focus-visible:outline-primary"
          :class="healthBorder[tile.health]"
          @click="emit('select', tile.tab)"
        >
          <span class="flex items-center justify-between gap-2">
            <span class="flex items-center gap-2 font-condensed text-sm font-semibold tracking-[0.08em] text-highlighted uppercase">
              <UIcon
                :name="tile.icon"
                class="size-4 text-muted"
              />
              {{ tile.title }}
            </span>
            <UBadge
              :color="HEALTH_COLORS[tile.health]"
              variant="subtle"
              size="sm"
              :icon="HEALTH_ICONS[tile.health]"
            >
              {{ healthLabel(tile.health) }}
            </UBadge>
          </span>
          <span class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-mono text-lg font-semibold tabular-nums text-highlighted">{{ tile.value }}</span>
            <ServerInfoScheduleBadge
              v-if="tile.schedule && nowMs !== null"
              :schedule="tile.schedule"
              :now-ms="nowMs"
            />
          </span>
          <span
            v-for="detail in tile.details"
            :key="detail"
            class="text-xs text-muted"
          >{{ detail }}</span>
          <span class="mt-auto inline-flex items-center gap-1 pt-1 text-xs text-primary">
            {{ t('serverInfo.overview.openTab') }}
            <UIcon
              name="i-lucide-arrow-right"
              class="size-3.5 transition-transform group-hover:translate-x-0.5"
            />
          </span>
        </button>
      </div>
    </section>

    <LayoutPanel :title="t('serverInfo.overview.serverTitle')">
      <div class="p-4 sm:p-5 space-y-3">
        <dl class="divide-y divide-default text-sm">
          <div class="flex items-center justify-between gap-4 py-2.5">
            <dt class="text-muted">
              {{ t('serverInfo.appVersion') }}
            </dt>
            <dd class="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              <span
                v-if="update?.checkedAt"
                class="text-xs text-muted"
              >{{ t('serverInfo.update.checked', { time: relativeTime(update.checkedAt) }) }}</span>
              <span class="font-mono text-xs font-medium text-highlighted">v{{ info.version }}</span>
              <UBadge
                v-if="update"
                :color="UPDATE_COLORS[update.state]"
                variant="subtle"
                size="sm"
              >
                {{ t(`serverInfo.update.state.${update.state}`, { version: update.latest?.version ?? '' }) }}
              </UBadge>
            </dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-2.5">
            <dt class="text-muted">
              {{ t('serverInfo.provider') }}
            </dt>
            <dd class="font-medium text-highlighted">
              {{ info.provider }}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-2.5">
            <dt class="text-muted">
              {{ t('serverInfo.contact.label') }}
            </dt>
            <dd>
              <UBadge
                :color="info.contact === 'set' ? 'success' : 'warning'"
                variant="subtle"
                size="sm"
              >
                {{ t(`serverInfo.contact.${info.contact}`) }}
              </UBadge>
            </dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-2.5">
            <dt class="text-muted">
              {{ t('serverInfo.database') }}
            </dt>
            <dd class="font-medium text-highlighted">
              {{ databaseLabel }}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-4 py-2.5">
            <dt class="text-muted">
              {{ t('serverInfo.alerts.feature') }}
            </dt>
            <dd>
              <UBadge
                :color="info.alerts.enabled ? 'success' : 'neutral'"
                variant="subtle"
                size="sm"
              >
                {{ info.alerts.enabled ? t('serverInfo.alerts.featureValue', { count: info.alerts.rules.length }) : t('serverInfo.disabled') }}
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
        </dl>
      </div>
    </LayoutPanel>
  </div>
</template>
