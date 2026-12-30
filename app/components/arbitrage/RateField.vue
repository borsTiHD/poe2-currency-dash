<script setup lang="ts">
import { formatArbitrageAmount, formatArbitragePercent } from '~/utils/arbitrageFormat'

const props = defineProps<{
  from: { name: string, image?: string }
  to: { name: string, image?: string }
  /** Units of `to` per 1 `from`: the recorded average and the visitor's own value. */
  average: number
  own: number | null
}>()

const emit = defineEmits<{ change: [rate: number | null] }>()

const { t, locale } = useI18n()

// The side worth more is the "1", fixed by the average so the field does not flip while the rate changes.
const inverted = computed(() => props.average < 1)
const one = computed(() => inverted.value ? props.to : props.from)
const other = computed(() => inverted.value ? props.from : props.to)

function oriented(rate: number): number {
  return Number((inverted.value ? 1 / rate : rate).toFixed(3))
}

const shown = computed(() => oriented(props.own ?? props.average))
const fieldKey = ref(0)

function update(value: number | null | undefined) {
  if (value === shown.value) return
  if (!value || value <= 0 || value === oriented(props.average)) emit('change', null)
  else emit('change', inverted.value ? 1 / value : value)
  // An emptied field falls back to the average even when nothing else changes.
  if (!value) fieldKey.value++
}
</script>

<template>
  <div class="space-y-1">
    <div class="flex items-center gap-1.5 text-xs">
      <span
        class="mr-auto"
        :class="own === null ? 'text-muted' : 'font-medium text-primary'"
      >{{ own === null ? t('arbitrage.plan.rateAverage') : t('arbitrage.plan.rateOwn') }}</span>
      <span class="text-default tabular-nums">1</span>
      <ItemIcon
        v-if="one.image"
        :src="one.image"
        :alt="one.name"
        class="size-4 shrink-0 object-contain"
      />
      <span class="text-dimmed">=</span>
      <UInputNumber
        :key="fieldKey"
        :model-value="shown"
        :min="0"
        :step-snapping="false"
        :format-options="{ maximumFractionDigits: 3 }"
        :increment="false"
        :decrement="false"
        disable-wheel-change
        size="xs"
        class="w-24"
        :highlight="own !== null"
        :aria-label="t('arbitrage.plan.rateLabel', { one: one.name, other: other.name })"
        @update:model-value="update"
      />
      <ItemIcon
        v-if="other.image"
        :src="other.image"
        :alt="other.name"
        class="size-4 shrink-0 object-contain"
      />
    </div>
    <p
      v-if="own !== null"
      class="flex items-center justify-end gap-1 text-[11px] leading-4 text-dimmed tabular-nums"
    >
      {{ t('arbitrage.plan.averageWas', { value: formatArbitrageAmount(oriented(average), locale), change: formatArbitragePercent((oriented(own) / oriented(average) - 1) * 100, locale) }) }}
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-rotate-ccw"
        class="-my-1 p-1"
        :aria-label="t('arbitrage.plan.rateReset')"
        :title="t('arbitrage.plan.rateReset')"
        @click="emit('change', null)"
      />
    </p>
  </div>
</template>
