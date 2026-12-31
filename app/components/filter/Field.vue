<script setup lang="ts">
defineProps<{
  label: string
  /** Several controls below one caption instead of one input. */
  group?: boolean
}>()
</script>

<template>
  <div class="min-w-0">
    <component
      :is="group ? 'span' : 'label'"
      class="mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase"
    >
      {{ label }}
    </component>
    <slot />
  </div>
</template>
