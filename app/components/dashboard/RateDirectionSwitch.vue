<script setup lang="ts">
import { formatTargetAmount } from '~/utils/rates'

const props = defineProps<{
  targetName: string
  targetImage?: string
  amount?: number
}>()

const inverted = defineModel<boolean>({ required: true })
const { t } = useI18n()
const MARKER = '\u0000'

function directionText(target: string): string {
  const params = { target, amount: formatTargetAmount(props.amount ?? 1) }
  return inverted.value ? t('filters.directionUnitInverted', params) : t('filters.directionUnit', params)
}

const parts = computed(() => {
  const [before = '', after = ''] = directionText(MARKER).split(MARKER)
  return { before: before.trim(), after: after.trim() }
})
const fullText = computed(() => directionText(props.targetName))
</script>

<template>
  <div class="inline-flex items-center gap-2 text-xs text-muted">
    <USwitch
      v-model="inverted"
      size="xs"
      :aria-label="t('filters.invertSwitch')"
      :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
    />
    <span
      class="inline-flex flex-wrap items-center gap-x-1"
      :aria-label="fullText"
    >
      <span aria-hidden="true">{{ parts.before }}</span>
      <UTooltip
        v-if="targetImage"
        :text="targetName"
      >
        <ItemIcon
          :src="targetImage"
          :alt="targetName"
          class="size-4.5 shrink-0 object-contain"
          loading="lazy"
        />
      </UTooltip>
      <span
        v-else
        aria-hidden="true"
        class="text-highlighted"
      >{{ targetName }}</span>
      <span aria-hidden="true">{{ parts.after }}</span>
    </span>
  </div>
</template>
