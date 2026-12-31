<script setup lang="ts">
import { useBrowserAlertExchanges, useBrowserAlerts } from '~/composables/useBrowserAlerts'
import { browserAlertSourceKey, rateForBrowserAlert, type BrowserAlertRule } from '~/utils/browserAlerts'
import { formatRateDisplay } from '~/utils/rates'
import { currencyDetailLink } from '~/utils/routes'
import { formatShortDateTime } from '~/utils/dateTime'

const { t, locale } = useI18n()
const alerts = useBrowserAlerts()
const { exchanges } = useBrowserAlertExchanges(alerts.rules)

const count = computed(() => alerts.rules.value.length)
const firing = computed(() => alerts.rules.value.filter(rule => rule.active).length)
const label = computed(() => t('browserAlerts.menuLabel', { count: count.value }))

function currentRate(rule: BrowserAlertRule): number | null {
  return rateForBrowserAlert(rule, exchanges.value.get(browserAlertSourceKey(rule)))
}

function ruleText(rule: BrowserAlertRule): string {
  return t(rule.condition === 'above' ? 'browserAlerts.ruleAbove' : 'browserAlerts.ruleBelow', {
    value: formatRateDisplay(rule.value),
    target: rule.targetName ?? rule.targetId
  })
}

function formatTime(value: number): string {
  return formatShortDateTime(value, locale.value)
}

function linkFor(rule: BrowserAlertRule) {
  return currencyDetailLink(rule.itemId, { league: rule.league, type: rule.type, target: rule.targetId })
}
</script>

<template>
  <UPopover :content="{ side: 'bottom', align: 'end' }">
    <UButton
      color="neutral"
      variant="ghost"
      size="sm"
      :icon="firing ? 'i-lucide-bell-ring' : 'i-lucide-bell'"
      :aria-label="label"
      class="relative"
    >
      <span
        v-if="count"
        class="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold"
        :class="firing ? 'bg-warning text-inverted' : 'bg-elevated text-toned ring ring-default'"
      >{{ count }}</span>
    </UButton>

    <template #content>
      <div class="w-88 max-w-[calc(100vw-2rem)] space-y-3 p-3 text-xs">
        <div class="flex items-baseline justify-between gap-2">
          <p class="text-sm font-medium text-highlighted">
            {{ t('browserAlerts.menuTitle') }}
          </p>
          <UButton
            v-if="count"
            color="neutral"
            variant="link"
            size="xs"
            :label="t('browserAlerts.clearAll')"
            @click="alerts.clear()"
          />
        </div>

        <p
          v-if="!count"
          class="text-muted"
        >
          {{ t('browserAlerts.empty') }}
        </p>

        <ul
          v-else
          class="max-h-80 space-y-1.5 overflow-y-auto"
        >
          <li
            v-for="rule in alerts.rules.value"
            :key="rule.id"
            class="flex items-center gap-2"
          >
            <ItemIcon
              v-if="rule.image"
              :src="rule.image"
              :alt="rule.name ?? rule.itemId"
              class="size-6 shrink-0 object-contain"
              loading="lazy"
            />
            <UIcon
              v-else
              name="i-lucide-coins"
              class="size-5 shrink-0 text-dimmed"
            />
            <div class="min-w-0 flex-1">
              <NuxtLink
                :to="linkFor(rule)"
                class="block truncate font-medium text-highlighted hover:underline hover:decoration-primary"
              >
                {{ rule.name ?? rule.itemId }}
              </NuxtLink>
              <p class="truncate text-muted">
                {{ ruleText(rule) }}
                <template v-if="currentRate(rule) !== null">
                  · {{ t('browserAlerts.now', { rate: formatRateDisplay(currentRate(rule)) }) }}
                </template>
              </p>
              <p class="truncate text-dimmed">
                {{ rule.league }}<template v-if="rule.lastTriggeredAt">
                  · {{ t('browserAlerts.lastTriggered', { time: formatTime(rule.lastTriggeredAt) }) }}
                </template>
              </p>
            </div>
            <UBadge
              v-if="rule.active"
              color="warning"
              variant="soft"
              size="sm"
              :label="t('browserAlerts.statusMet')"
            />
            <UButton
              color="neutral"
              variant="ghost"
              size="xs"
              icon="i-lucide-trash-2"
              :aria-label="t('browserAlerts.remove')"
              @click="alerts.remove(rule.id)"
            />
          </li>
        </ul>

        <div class="space-y-1.5 border-t border-default pt-2.5 text-muted">
          <p v-if="alerts.permission.value === 'granted'">
            {{ t('browserAlerts.permissionGranted') }}
          </p>
          <template v-else>
            <p>{{ alerts.permission.value === 'denied' ? t('browserAlerts.permissionDenied') : alerts.permission.value === 'unsupported' ? t('browserAlerts.permissionUnsupported') : t('browserAlerts.permissionHint') }}</p>
            <UButton
              v-if="alerts.permission.value === 'default'"
              size="xs"
              color="neutral"
              variant="outline"
              icon="i-lucide-bell-dot"
              :label="t('browserAlerts.enableNotifications')"
              @click="alerts.requestPermission()"
            />
          </template>
          <p class="text-dimmed">
            {{ t('browserAlerts.openTabNote') }}
          </p>
        </div>
      </div>
    </template>
  </UPopover>
</template>
