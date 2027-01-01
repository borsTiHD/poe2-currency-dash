<script setup lang="ts">
/** What the numbers next to it leave out; nothing is shown without any. */
defineProps<{ texts: string[] }>()
const { t } = useI18n()
</script>

<template>
  <section
    v-if="texts.length"
    :aria-label="t('armoury.sums.gaps.title')"
    class="border-l-2 border-warning pl-3 text-sm"
  >
    <h3 class="font-medium text-highlighted">
      {{ t('armoury.sums.gaps.title') }}
    </h3>
    <ul class="mt-1 space-y-1 text-xs leading-5">
      <li
        v-for="text in texts"
        :key="text"
        class="break-words whitespace-pre-line"
      >
        {{ text }}
      </li>
    </ul>
  </section>
</template>
