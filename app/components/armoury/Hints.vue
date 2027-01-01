<script setup lang="ts">
/** Things worth a look; they never block anything. */
defineProps<{ texts: string[] }>()
</script>

<template>
  <ul
    v-if="texts.length"
    class="space-y-1.5 text-sm"
  >
    <li
      v-for="text in texts"
      :key="text"
      class="flex gap-2"
    >
      <UIcon
        name="i-lucide-triangle-alert"
        class="mt-0.5 size-4 shrink-0 text-warning"
      />
      {{ text }}
    </li>
  </ul>
</template>
