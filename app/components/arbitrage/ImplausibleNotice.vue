<script setup lang="ts">
import type { ArbitrageIssue } from '~/utils/arbitrageMarket'

defineProps<{
  count: number
  reasons: Array<{ issue: ArbitrageIssue, count: number }>
}>()

const hidden = defineModel<boolean>('hidden', { required: true })

const { t } = useI18n()
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-default px-4 py-2 text-xs text-muted sm:px-5"
  >
    <UIcon
      :name="hidden ? 'i-lucide-shield-check' : 'i-lucide-triangle-alert'"
      class="size-3.5 shrink-0"
      :class="hidden ? 'text-success' : 'text-warning'"
    />
    <span>{{ t(hidden ? 'arbitrage.implausibleHidden' : 'arbitrage.implausibleShown', { count: count }) }}</span>
    <UTooltip
      v-for="reason in reasons"
      :key="reason.issue"
      :text="t(`arbitrage.issues.${reason.issue}Hint`)"
      :ui="{ content: 'h-auto max-w-sm', text: 'whitespace-normal' }"
    >
      <span class="cursor-help rounded-xs border border-default px-1.5 py-0.5 text-[11px] tabular-nums">{{ t(`arbitrage.issues.${reason.issue}`) }} · {{ reason.count }}</span>
    </UTooltip>
    <UButton
      color="neutral"
      variant="link"
      size="xs"
      class="px-0"
      @click="hidden = !hidden"
    >
      {{ t(hidden ? 'arbitrage.implausibleShow' : 'arbitrage.implausibleHide') }}
    </UButton>
  </div>
</template>
