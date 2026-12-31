<script setup lang="ts">
const props = defineProps<{
  options: Array<{ label: string, value: string }>
  loading?: boolean
  /** Marks leagues the server records. */
  showRecorded?: boolean
}>()

const { t } = useI18n()
const league = defineModel<string>({ required: true })
const recording = useRecording()
const isMarked = (value: string) => Boolean(props.showRecorded) && recording.isRecordedLeague(value)
</script>

<template>
  <FilterField :label="t('filters.league')">
    <USelectMenu
      v-model="league"
      :items="options"
      value-key="value"
      label-key="label"
      :loading="loading"
      :placeholder="t('filters.selectLeague')"
      class="w-full"
    >
      <template #item-trailing="{ item }">
        <UIcon
          v-if="isMarked(item.value)"
          name="i-lucide-database"
          class="size-3.5 text-primary"
          :aria-label="t('recording.recordedLeague')"
        />
      </template>
    </USelectMenu>
  </FilterField>
</template>
