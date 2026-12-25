<script setup lang="ts">
import type { SnapshotBudget } from '~~/shared/types/poe'

const props = defineProps<{
  budget: SnapshotBudget
}>()

const { t } = useI18n()

function formatDuration(ms: number): string {
  if (ms < 60_000) return t('serverInfo.budget.seconds', { count: Math.round(ms / 1000) })
  return t('serverInfo.budget.minutes', { count: Math.round(ms / 6_000) / 10 })
}

const statusColor = computed(() => props.budget.status === 'exceeds' ? 'error' : props.budget.status === 'tight' ? 'warning' : 'success')
const statusIcon = computed(() => props.budget.status === 'ok' ? 'i-lucide-circle-check' : 'i-lucide-triangle-alert')
</script>

<template>
  <div class="space-y-2 border border-default bg-default p-3 text-xs">
    <div class="flex items-center justify-between gap-2">
      <p class="font-medium text-highlighted">
        {{ t('serverInfo.budget.title') }}
      </p>
      <UBadge
        :color="statusColor"
        :icon="statusIcon"
        variant="subtle"
        size="sm"
      >
        {{ t(`serverInfo.budget.status.${budget.status}`) }}
      </UBadge>
    </div>
    <dl class="space-y-1">
      <div class="flex justify-between gap-2">
        <dt class="text-muted">
          {{ t('serverInfo.budget.requestsPerRun') }}
        </dt>
        <dd class="text-highlighted tabular-nums">
          {{ t('serverInfo.budget.requestsPerRunValue', { leagues: budget.leagueCount, types: budget.typeCount, count: budget.requestsPerRun }) }}
        </dd>
      </div>
      <div
        v-if="budget.gggTypeCount > 0"
        class="flex justify-between gap-2"
      >
        <dt class="text-muted">
          {{ t('serverInfo.budget.gggTypes') }}
        </dt>
        <dd class="text-highlighted tabular-nums">
          {{ t('serverInfo.budget.gggTypesValue', { count: budget.gggTypeCount }) }}
        </dd>
      </div>
      <div class="flex justify-between gap-2">
        <dt class="text-muted">
          {{ t('serverInfo.budget.runDuration') }}
        </dt>
        <dd class="text-highlighted tabular-nums">
          {{ t('serverInfo.budget.runDurationValue', { duration: formatDuration(budget.estimatedRunMs), interval: formatDuration(budget.intervalMs) }) }}
        </dd>
      </div>
      <div class="flex justify-between gap-2">
        <dt class="text-muted">
          {{ t('serverInfo.budget.perHour') }}
        </dt>
        <dd class="text-highlighted tabular-nums">
          {{ budget.requestsPerHour }}
        </dd>
      </div>
      <div class="flex justify-between gap-2">
        <dt class="text-muted">
          {{ t('serverInfo.budget.interactive') }}
        </dt>
        <dd class="text-highlighted tabular-nums">
          {{ budget.interactive.requestLimit > 0
            ? t('serverInfo.budget.interactiveValue', { count: budget.interactive.requestLimit, minutes: budget.interactive.windowMinutes, wait: budget.interactive.maxWaitSeconds })
            : t('serverInfo.budget.interactiveOff') }}
        </dd>
      </div>
    </dl>
    <p class="text-muted">
      {{ t('serverInfo.budget.note', { spacing: formatDuration(budget.minIntervalMs) }) }}
      <span v-if="budget.leaguesAutomatic">{{ t('serverInfo.budget.autoLeague') }}</span>
    </p>
    <p
      v-if="budget.status !== 'ok'"
      :class="budget.status === 'exceeds' ? 'text-error' : 'text-warning'"
    >
      {{ t(`serverInfo.budget.hint.${budget.status}`) }}
    </p>
  </div>
</template>
