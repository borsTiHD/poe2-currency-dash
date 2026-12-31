<script setup lang="ts">
const { t } = useI18n()
const route = useRoute()
const open = ref(false)

defineShortcuts({
  'meta_k': {
    usingInput: true,
    handler: () => {
      open.value = !open.value
    }
  },
  '/': () => {
    open.value = true
  }
})

watch(() => route.path, () => {
  open.value = false
})

/** Full screen on phones, otherwise anchored at the top so the input stays put while the results change. */
const contentClass = [
  'top-0 h-dvh max-h-dvh w-screen max-w-none translate-y-0 rounded-none ring-0',
  'sm:top-[min(10dvh,6rem)] sm:h-auto sm:max-h-[min(38rem,80dvh)] sm:w-[calc(100vw-2rem)] sm:max-w-xl sm:rounded-xs sm:ring'
].join(' ')
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('globalSearch.title')"
    :description="t('globalSearch.description')"
    :ui="{ content: contentClass }"
  >
    <button
      type="button"
      class="flex size-8 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xs text-sm text-toned transition-colors hover:bg-elevated hover:text-highlighted md:w-auto md:min-w-0 md:max-w-80 md:flex-1 md:justify-start md:bg-elevated md:px-2.5 md:text-muted md:ring md:ring-accented md:ring-inset md:hover:bg-accented"
      :aria-label="t('globalSearch.open')"
      aria-keyshortcuts="Control+K Meta+K /"
    >
      <UIcon
        name="i-lucide-search"
        class="size-4 shrink-0"
      />
      <span class="hidden min-w-0 flex-1 truncate text-left md:inline">{{ t('globalSearch.trigger') }}</span>
      <span
        class="hidden shrink-0 items-center gap-0.5 md:flex"
        aria-hidden="true"
      >
        <UKbd
          value="meta"
          size="sm"
        />
        <UKbd
          value="K"
          size="sm"
        />
      </span>
    </button>

    <template #content="{ close }">
      <LazyHeaderSearchPanel @close="close" />
    </template>
  </UModal>
</template>
