<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import { useBrowserAlerts } from '~/composables/useBrowserAlerts'
import {
  MAX_BROWSER_ALERT_SOURCES,
  MAX_BROWSER_ALERTS,
  conditionHolds,
  type BrowserAlertCondition
} from '~/utils/browserAlerts'
import { formatRateDisplay } from '~/utils/rates'

const props = withDefaults(defineProps<{
  league: string
  type: ExchangeType
  itemId: string
  name: string
  image?: string
  targetId: string
  targetName: string
  rate: number | null
  size?: 'xs' | 'sm' | 'md'
}>(), { size: 'sm', image: undefined })

const { t } = useI18n()
const toast = useToast()
const alerts = useBrowserAlerts()

const open = ref(false)
const condition = ref<BrowserAlertCondition>('above')
const value = ref<number | undefined>(undefined)

const itemRules = computed(() => alerts.rules.value.filter(rule =>
  rule.league === props.league && rule.type === props.type && rule.itemId === props.itemId))
const active = computed(() => itemRules.value.length > 0)
const label = computed(() => t('browserAlerts.buttonLabel', { name: props.name }))

const conditionOptions = computed(() => [
  { label: t('browserAlerts.above'), value: 'above' as BrowserAlertCondition },
  { label: t('browserAlerts.below'), value: 'below' as BrowserAlertCondition }
])

function roundForInput(rate: number): number {
  if (rate >= 100) return Math.round(rate)
  if (rate >= 1) return Math.round(rate * 10) / 10
  return Number(rate.toPrecision(2))
}

watch(open, (isOpen) => {
  if (!isOpen || props.rate === null) return
  condition.value = 'above'
  value.value = roundForInput(props.rate * 1.1)
})

const valueValid = computed(() => typeof value.value === 'number' && Number.isFinite(value.value) && value.value > 0)
const alreadyHolds = computed(() => valueValid.value && props.rate !== null
  && conditionHolds(condition.value, value.value as number, props.rate))

function create() {
  if (!valueValid.value) return
  const result = alerts.add({
    league: props.league,
    type: props.type,
    itemId: props.itemId,
    targetId: props.targetId,
    condition: condition.value,
    value: value.value as number,
    name: props.name,
    image: props.image,
    targetName: props.targetName
  }, props.rate)
  if (result === 'added') {
    toast.add({ title: t('browserAlerts.created'), description: t('browserAlerts.openTabNote'), color: 'success', icon: 'i-lucide-bell' })
    return
  }
  const description = result === 'limitAlerts'
    ? t('browserAlerts.limitAlerts', { max: MAX_BROWSER_ALERTS })
    : result === 'limitSources'
      ? t('browserAlerts.limitSources', { max: MAX_BROWSER_ALERT_SOURCES })
      : t('browserAlerts.invalid')
  toast.add({ title: t('browserAlerts.notCreated'), description, color: 'warning', icon: 'i-lucide-bell-off' })
}

async function enableNotifications() {
  await alerts.requestPermission()
}
</script>

<template>
  <UPopover
    v-model:open="open"
    :content="{ side: 'bottom', align: 'start' }"
  >
    <UTooltip :text="label">
      <UButton
        :icon="active ? 'i-lucide-bell-ring' : 'i-lucide-bell-plus'"
        :color="active ? 'primary' : 'neutral'"
        :variant="active ? 'soft' : 'ghost'"
        :size="size"
        :aria-label="label"
        :disabled="rate === null"
        :class="active ? '' : 'text-dimmed'"
      />
    </UTooltip>

    <template #content>
      <form
        class="w-80 space-y-3 p-3 text-xs"
        @submit.prevent="create"
      >
        <div class="space-y-0.5">
          <p class="text-sm font-medium text-highlighted">
            {{ t('browserAlerts.formTitle', { name }) }}
          </p>
          <p class="text-muted">
            {{ t('browserAlerts.currentRate', { rate: formatRateDisplay(rate), target: targetName }) }}
          </p>
        </div>

        <div class="flex items-center gap-2">
          <USelect
            v-model="condition"
            :items="conditionOptions"
            size="sm"
            class="w-32"
            :aria-label="t('browserAlerts.conditionLabel')"
          />
          <UInput
            v-model.number="value"
            type="number"
            min="0"
            step="any"
            size="sm"
            class="min-w-0 flex-1"
            :aria-label="t('browserAlerts.valueLabel', { target: targetName })"
          />
        </div>
        <p class="text-muted">
          {{ t('browserAlerts.unit', { target: targetName, name }) }}
        </p>
        <p
          v-if="alreadyHolds"
          class="text-warning"
        >
          {{ t('browserAlerts.alreadyHolds') }}
        </p>

        <UButton
          type="submit"
          size="sm"
          icon="i-lucide-bell-plus"
          :disabled="!valueValid"
          :label="t('browserAlerts.create')"
          block
        />

        <div
          v-if="alerts.permission.value !== 'granted'"
          class="space-y-1.5 border-t border-default pt-2.5 text-muted"
        >
          <p>{{ alerts.permission.value === 'denied' ? t('browserAlerts.permissionDenied') : alerts.permission.value === 'unsupported' ? t('browserAlerts.permissionUnsupported') : t('browserAlerts.permissionHint') }}</p>
          <UButton
            v-if="alerts.permission.value === 'default'"
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-bell-dot"
            :label="t('browserAlerts.enableNotifications')"
            @click="enableNotifications"
          />
        </div>

        <ul
          v-if="itemRules.length"
          class="space-y-1 border-t border-default pt-2.5"
        >
          <li
            v-for="rule in itemRules"
            :key="rule.id"
            class="flex items-center gap-2"
          >
            <UIcon
              :name="rule.condition === 'above' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'"
              class="size-3.5 shrink-0 text-dimmed"
            />
            <span class="min-w-0 flex-1 truncate text-toned">
              {{ t(rule.condition === 'above' ? 'browserAlerts.ruleAbove' : 'browserAlerts.ruleBelow', { value: formatRateDisplay(rule.value), target: rule.targetName ?? rule.targetId }) }}
            </span>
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

        <p class="text-dimmed">
          {{ t('browserAlerts.openTabNote') }}
        </p>
      </form>
    </template>
  </UPopover>
</template>
