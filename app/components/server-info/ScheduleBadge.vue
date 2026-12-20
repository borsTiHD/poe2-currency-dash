<script setup lang="ts">
import { formatCountdown } from '~/utils/countdown'
import type { ScheduleState } from '~/utils/serverInfoStatus'

const props = defineProps<{
  schedule: ScheduleState
  nowMs: number
}>()

const { t, locale } = useI18n()

const label = computed(() => props.schedule.running
  ? t('serverInfo.diagnostics.runningNow')
  : t('serverInfo.diagnostics.countdown', { countdown: formatCountdown(props.schedule.at - props.nowMs) }))
const title = computed(() => t('serverInfo.diagnostics.nextRun', { time: new Date(props.schedule.at).toLocaleString(locale.value) }))
</script>

<template>
  <UBadge
    :color="schedule.running ? 'warning' : 'primary'"
    variant="subtle"
    size="sm"
    :icon="schedule.running ? 'i-lucide-loader-circle' : 'i-lucide-timer'"
    class="font-mono tabular-nums"
    :title="title"
  >
    {{ label }}
  </UBadge>
</template>
