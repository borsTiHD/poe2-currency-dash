<script setup lang="ts">
import type { GggArbitrageCurrency } from '~~/shared/types/poe'

const props = defineProps<{
  start: number
  currency: GggArbitrageCurrency
  canDecrease: boolean
  canIncrease: boolean
  customized: boolean
}>()

const emit = defineEmits<{
  amount: [value: number]
  step: [direction: 1 | -1]
  reset: []
}>()

const showExact = defineModel<boolean>('exact', { required: true })
const { t } = useI18n()
const fieldKey = ref(0)

function changeAmount(value: number | null | undefined) {
  if (value === props.start) return
  if (value) emit('amount', value)
  // The plan may keep its amount (rounded down to what the loop needs), then the field has to be redrawn.
  nextTick(() => fieldKey.value++)
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
    <div class="flex items-center gap-2">
      <span class="text-xs text-muted">{{ t('arbitrage.plan.amount') }}</span>
      <UFieldGroup size="sm">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-minus"
          :disabled="!canDecrease"
          :aria-label="t('arbitrage.plan.less')"
          :title="t('arbitrage.plan.less')"
          @click="emit('step', -1)"
        />
        <UInputNumber
          :key="fieldKey"
          :model-value="start"
          :min="1"
          :max="1000000000"
          :step-snapping="false"
          :format-options="{ maximumFractionDigits: 0 }"
          :increment="false"
          :decrement="false"
          disable-wheel-change
          class="w-24"
          :aria-label="t('arbitrage.plan.amountLabel', { base: t(`arbitrage.currency.${currency}`) })"
          @update:model-value="changeAmount"
        />
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-plus"
          :disabled="!canIncrease"
          :aria-label="t('arbitrage.plan.more')"
          :title="t('arbitrage.plan.more')"
          @click="emit('step', 1)"
        />
      </UFieldGroup>
      <span class="text-xs text-default">{{ t(`arbitrage.currency.${currency}`) }}</span>
    </div>
    <UButton
      v-if="customized"
      color="neutral"
      variant="ghost"
      size="xs"
      icon="i-lucide-rotate-ccw"
      @click="emit('reset')"
    >
      {{ t('arbitrage.reset') }}
    </UButton>
    <USwitch
      v-model="showExact"
      size="xs"
      class="ml-auto"
      :label="t('arbitrage.plan.showExact')"
    />
  </div>
</template>
