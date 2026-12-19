<script setup lang="ts">
import { MAX_TARGET_AMOUNT, MIN_TARGET_AMOUNT, normalizeTargetAmount } from '~/utils/rates'

const amount = defineModel<number>({ default: 1 })
const { t } = useI18n()

const value = computed<number | null>({
  get: () => amount.value,
  set: (next) => {
    amount.value = normalizeTargetAmount(next) ?? 1
  }
})
</script>

<template>
  <UTooltip :text="t('filters.targetAmountHint')">
    <UInputNumber
      v-model="value"
      :min="MIN_TARGET_AMOUNT"
      :max="MAX_TARGET_AMOUNT"
      :step="1"
      :step-snapping="false"
      :format-options="{ maximumFractionDigits: 2 }"
      :increment="false"
      :decrement="false"
      :aria-label="t('filters.targetAmount')"
      :ui="{ base: 'text-center' }"
    />
  </UTooltip>
</template>
