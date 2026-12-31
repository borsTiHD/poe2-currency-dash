<script setup lang="ts">
/** Panel that stands in for content that is still loading. */
defineProps<{ label: string }>()
</script>

<template>
  <LayoutPanel class="flex items-center justify-center gap-2 py-14 text-sm text-muted">
    <UIcon
      name="i-lucide-loader-circle"
      class="size-4 animate-spin text-primary"
    />
    {{ label }}
  </LayoutPanel>
</template>
