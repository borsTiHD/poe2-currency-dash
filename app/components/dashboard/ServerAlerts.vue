<script setup lang="ts">
import type { AlertRule, AlertRuleState, AlertsInfo } from '~~/shared/types/poe'
import { formatRate } from '~/utils/rates'
import { isGggAlertCondition } from '~~/shared/utils/alertConditions'

defineProps<{
  alerts: AlertsInfo
}>()

const { t, locale } = useI18n()
const { formatDateTime: formatLocal } = useLocalDateTime()

function formatDateTime(ts: number | null): string {
  if (!ts) return '—'
  return formatLocal(ts)
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${formatRate(value)}`
}

function conditionLabel(rule: AlertRule): string {
  if (rule.condition === 'changePercent') {
    return t('serverInfo.alerts.conditionChange', { value: signed(rule.value), hours: rule.windowHours ?? 24 })
  }
  if (rule.condition === 'gggVolumeChange') return t('serverInfo.alerts.conditionVolume', { value: signed(rule.value) })
  return t(`serverInfo.alerts.condition.${rule.condition}`, { value: formatRate(rule.value), target: rule.targetId })
}

function valueLabel(rule: AlertRule, state: AlertRuleState): string {
  if (state.lastValue === null) return '—'
  switch (rule.condition) {
    case 'changePercent':
    case 'gggVolumeChange':
      return `${signed(state.lastValue)} %`
    case 'gggSwingAbove':
      return `${formatRate(state.lastValue)} %`
    case 'gggStockBelow':
      return t('serverInfo.alerts.units', { value: Math.round(state.lastValue).toLocaleString(locale.value) })
    default:
      return `${formatRate(state.lastValue)} ${rule.targetId}`
  }
}
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="border-b border-default px-4 py-3 sm:px-5">
      <div class="space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('serverInfo.alerts.title') }}
        </h2>
        <p class="text-xs text-muted">
          {{ t('serverInfo.alerts.subtitle') }}
        </p>
      </div>
    </header>
    <div class="space-y-4 p-4 sm:p-5">
      <div class="grid gap-2 text-xs sm:grid-cols-2">
        <p class="text-muted">
          {{ t('serverInfo.alerts.channels') }}:
          <span class="font-medium text-highlighted">
            {{ alerts.channels.length ? alerts.channels.map(channel => `${channel.id} (${channel.type})`).join(', ') : '—' }}
          </span>
        </p>
        <p class="text-muted sm:text-right">
          {{ t('serverInfo.trackedConfig') }}:
          <span class="font-mono break-all text-dimmed">{{ alerts.configPath }}</span>
        </p>
      </div>

      <UAlert
        v-if="!alerts.enabled"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('serverInfo.alerts.disabled')"
      />

      <UAlert
        v-else-if="!alerts.rules.length"
        color="neutral"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('serverInfo.alerts.empty')"
      />

      <div
        v-else
        class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      >
        <div
          v-for="rule in alerts.rules"
          :key="rule.id"
          class="flex flex-col gap-2 border border-t-2 border-default border-t-primary bg-default p-3"
        >
          <div class="min-w-0 space-y-1">
            <p class="truncate text-sm font-medium text-highlighted">
              {{ rule.label || rule.id }}
            </p>
            <p class="truncate font-mono text-[11px] text-dimmed">
              {{ rule.itemId }} / {{ rule.targetId }} · {{ t(`categories.${rule.type}`) }}
            </p>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <UBadge
              v-if="isGggAlertCondition(rule.condition)"
              color="primary"
              variant="subtle"
              size="sm"
              icon="i-lucide-arrow-left-right"
            >
              {{ t('serverInfo.alerts.exchangeBadge') }}
            </UBadge>
            <UBadge
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ conditionLabel(rule) }}
            </UBadge>
            <UBadge
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ t('serverInfo.alerts.cooldown', { minutes: rule.cooldownMinutes }) }}
            </UBadge>
            <UBadge
              color="neutral"
              variant="subtle"
              size="sm"
            >
              {{ rule.league || t('serverInfo.alerts.allLeagues') }}
            </UBadge>
          </div>
          <p
            v-if="!rule.states.length"
            class="text-xs text-dimmed"
          >
            {{ isGggAlertCondition(rule.condition) ? t('serverInfo.alerts.notCheckedGgg') : t('serverInfo.alerts.notChecked') }}
          </p>
          <dl
            v-for="state in rule.states"
            :key="state.league"
            class="space-y-0.5 border-t border-default pt-2 text-xs"
          >
            <div class="flex items-center justify-between gap-2">
              <dt class="truncate text-muted">
                {{ state.league }}
              </dt>
              <dd>
                <UBadge
                  :color="state.active ? 'warning' : 'neutral'"
                  variant="subtle"
                  size="sm"
                >
                  {{ state.active ? t('serverInfo.alerts.active') : t('serverInfo.alerts.idle') }}
                </UBadge>
              </dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-muted">
                {{ t('serverInfo.alerts.lastValue') }}
              </dt>
              <dd class="text-highlighted tabular-nums">
                {{ valueLabel(rule, state) }}
              </dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-muted">
                {{ t('serverInfo.alerts.lastChecked') }}
              </dt>
              <dd class="text-toned tabular-nums">
                {{ formatDateTime(state.lastCheckedAt) }}
              </dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-muted">
                {{ t('serverInfo.alerts.lastTriggered') }}
              </dt>
              <dd class="text-toned tabular-nums">
                {{ formatDateTime(state.lastTriggeredAt) }}
              </dd>
            </div>
            <div class="flex justify-between gap-2">
              <dt class="text-muted">
                {{ t('serverInfo.alerts.lastDelivered') }}
              </dt>
              <dd class="text-toned tabular-nums">
                {{ formatDateTime(state.lastDeliveredAt) }}
              </dd>
            </div>
            <dd
              v-if="state.lastError"
              class="pt-1 text-error"
            >
              {{ state.lastError }}
            </dd>
          </dl>
        </div>
      </div>
    </div>
  </section>
</template>
