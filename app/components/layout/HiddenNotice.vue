<script setup lang="ts">
import type { LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  page: LayoutPage
}>()

const { t } = useI18n()
const { setHidden, showAll, hiddenSections } = useLayoutPreferences()

const hidden = hiddenSections(props.page)
</script>

<template>
  <aside
    v-if="hidden.length"
    class="flex flex-wrap items-center gap-x-3 gap-y-2 border border-dashed border-default px-4 py-2.5 text-xs text-muted"
    :aria-label="t('layout.hiddenNoticeLabel')"
  >
    <span class="inline-flex items-center gap-1.5">
      <UIcon
        name="i-lucide-eye-off"
        class="size-3.5 text-dimmed"
      />
      {{ t('layout.hiddenNotice', hidden.length) }}
    </span>
    <UButton
      v-for="section in hidden"
      :key="section.id"
      size="xs"
      color="neutral"
      variant="soft"
      icon="i-lucide-eye"
      :label="t(section.labelKey)"
      :aria-label="t('layout.showSection', { section: t(section.labelKey) })"
      @click="setHidden(page, section.id, false)"
    />
    <UButton
      v-if="hidden.length > 1"
      size="xs"
      color="neutral"
      variant="link"
      class="sm:ml-auto"
      :label="t('layout.showAll')"
      @click="showAll(page)"
    />
  </aside>
</template>
