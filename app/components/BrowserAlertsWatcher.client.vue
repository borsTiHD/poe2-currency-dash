<script setup lang="ts">
import { useBrowserAlertExchanges, useBrowserAlerts } from '~/composables/useBrowserAlerts'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { evaluateBrowserAlerts, type BrowserAlertTrigger } from '~/utils/browserAlerts'
import { miniRefreshIntervalMs } from '~/utils/miniView'
import { formatRateDisplay } from '~/utils/rates'

const { t } = useI18n()
const toast = useToast()
const runtimeConfig = useRuntimeConfig()
const alerts = useBrowserAlerts()
const { exchangeCacheMinutes } = useAppFeatures()

const refetchIntervalMs = computed<number | false>(() => alerts.rules.value.length
  ? miniRefreshIntervalMs(exchangeCacheMinutes.value)
  : false)
const { exchanges } = useBrowserAlertExchanges(alerts.rules, refetchIntervalMs)

function describe(trigger: BrowserAlertTrigger) {
  const { rule, rate } = trigger
  const name = rule.name ?? rule.itemId
  const target = rule.targetName ?? rule.targetId
  return {
    title: t(rule.condition === 'above' ? 'browserAlerts.triggeredAbove' : 'browserAlerts.triggeredBelow', { name }),
    body: t('browserAlerts.triggeredBody', {
      rate: formatRateDisplay(rate),
      value: formatRateDisplay(rule.value),
      target,
      league: rule.league
    })
  }
}

function notify(trigger: BrowserAlertTrigger) {
  const { title, body } = describe(trigger)
  toast.add({ title, description: body, color: 'warning', icon: 'i-lucide-bell-ring', duration: 15_000 })
  if (alerts.permission.value !== 'granted' || typeof Notification === 'undefined') return
  try {
    const notification = new Notification(title, {
      body,
      tag: `poe2-alert-${trigger.rule.id}`,
      icon: `${runtimeConfig.app.baseURL}icon-192.png`
    })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
  } catch {
    // some platforms only allow notifications from a service worker; the toast is shown anyway
  }
}

watch([exchanges, alerts.rules, alerts.loaded], () => {
  if (!alerts.loaded.value || !alerts.rules.value.length || !exchanges.value.size) return
  const result = evaluateBrowserAlerts(alerts.rules.value, exchanges.value, Date.now())
  if (!result.changed) return
  alerts.set(result.rules)
  result.triggered.forEach(notify)
})
</script>

<template>
  <span class="hidden" />
</template>
