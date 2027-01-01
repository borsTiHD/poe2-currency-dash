<script setup lang="ts">
/** Frame around a wish, so that nobody takes it for something worn, also without colors. */
const { t } = useI18n()
</script>

<template>
  <div class="border-4 border-double border-primary bg-item-surface">
    <p class="flex items-center justify-center gap-1.5 px-4 pt-2 pb-1.5 font-condensed text-xs font-semibold tracking-[0.1em] text-item-normal uppercase">
      <UIcon
        name="i-lucide-bookmark"
        class="size-3.5"
      />
      {{ t('armoury.wish.label') }}
    </p>
    <slot />
  </div>
</template>
