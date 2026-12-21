<script setup lang="ts" generic="T extends ChangeRangeMode">
import type { ChangeRangeMode } from '~~/shared/types/constants'

defineProps<{
  options: Array<{ label: string, value: T, disabled?: boolean, external?: boolean }>
  label: string
}>()

const { t } = useI18n()
const range = defineModel<T>({ required: true })

function shortLabel(value: T): string {
  return value === 'all' ? t('filters.rangeAll') : value
}
</script>

<template>
  <div
    class="flex"
    role="radiogroup"
    :aria-label="label"
  >
    <UTooltip
      v-for="(option, index) in options"
      :key="option.value"
      :text="option.label"
      :delay-duration="300"
    >
      <button
        type="button"
        role="radio"
        :aria-checked="range === option.value"
        :aria-label="option.label"
        :disabled="option.disabled"
        class="inline-flex h-8 min-w-fit max-w-14 flex-1 items-center justify-center gap-1 border px-1.5 xl:px-2.5 font-condensed text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:text-dimmed disabled:line-through disabled:decoration-1"
        :class="[
          index > 0 ? '-ml-px' : '',
          range === option.value
            ? 'relative z-10 border-(--ui-text-highlighted) bg-(--ui-text-highlighted) text-inverted'
            : 'border-accented bg-default text-toned enabled:hover:bg-elevated enabled:hover:text-highlighted'
        ]"
        @click="range = option.value"
      >
        {{ shortLabel(option.value) }}
        <UIcon
          v-if="option.external"
          name="i-lucide-globe"
          class="size-3 shrink-0"
          :class="range === option.value ? '' : 'text-info'"
          aria-hidden="true"
        />
      </button>
    </UTooltip>
  </div>
</template>
