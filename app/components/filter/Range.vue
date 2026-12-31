<script setup lang="ts" generic="T extends ChangeRangeMode">
import type { ChangeRangeMode } from '~~/shared/types/constants'

/** Time range; notes about the data source go into the slot. */
defineProps<{
  options: Array<{ label: string, value: T, disabled?: boolean, external?: boolean }>
}>()

const { t } = useI18n()
const range = defineModel<T>({ required: true })
</script>

<template>
  <FilterField
    :label="t('filters.timeRange')"
    group
  >
    <DashboardRangeSelect
      v-model="range"
      :options="options"
      :label="t('filters.timeRange')"
    />
    <slot />
  </FilterField>
</template>
