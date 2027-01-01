<script setup lang="ts" generic="Value extends string | number">
/** A few answers next to each other, one of them is chosen. */
defineProps<{
  label: string
  options: Array<{ value: Value, label: string }>
  size?: 'xs' | 'sm'
}>()
const chosen = defineModel<Value | undefined>({ required: true })
</script>

<template>
  <div
    role="group"
    :aria-label="label"
    class="flex flex-wrap gap-1.5"
  >
    <UButton
      v-for="option in options"
      :key="option.value"
      :size="size ?? 'sm'"
      :color="option.value === chosen ? 'primary' : 'neutral'"
      :variant="option.value === chosen ? 'solid' : 'outline'"
      :aria-pressed="option.value === chosen"
      @click="chosen = option.value"
    >
      {{ option.label }}
    </UButton>
  </div>
</template>
