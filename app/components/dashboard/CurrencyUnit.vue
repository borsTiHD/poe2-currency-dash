<script setup lang="ts">
defineProps<{
  name: string
  image?: string
}>()
</script>

<template>
  <ItemIcon
    v-if="image"
    :src="image"
    :alt="name"
    :title="name"
    class="inline-block size-4 object-contain align-text-bottom"
    loading="lazy"
  />
  <span
    v-else
    class="inline-block max-w-24 truncate align-bottom text-xs text-dimmed"
    :title="name"
  >{{ name }}</span>
</template>
