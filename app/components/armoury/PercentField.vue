<script setup lang="ts">
/** Whole percent, also below zero; empty is not the same as zero. */
defineProps<{
  label: string
  min?: number
  max?: number
  placeholder?: string
  invalid?: boolean
}>()
const value = defineModel<number | undefined>({ required: true })
</script>

<template>
  <UInputNumber
    :model-value="value ?? null"
    :min="min"
    :max="max"
    :format-options="{ maximumFractionDigits: 0 }"
    :increment="false"
    :decrement="false"
    :placeholder="placeholder"
    :aria-label="label"
    :aria-invalid="invalid || undefined"
    :color="invalid ? 'error' : undefined"
    :highlight="invalid"
    disable-wheel-change
    size="sm"
    class="w-full"
    @update:model-value="value = $event ?? undefined"
  />
</template>
