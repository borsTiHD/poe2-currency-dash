<script setup lang="ts">
/** Says on the card of an item that somebody changed it by hand. */
const { t } = useI18n()
</script>

<template>
  <p class="flex shrink-0 items-center justify-center gap-1.5 border-b border-dashed border-item-frame/70 px-4 py-1 font-sans text-xs text-item-normal">
    <UIcon
      name="i-lucide-pencil"
      class="size-3 shrink-0"
    />
    {{ t('armoury.edit.note') }}
  </p>
</template>
