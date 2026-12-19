<script setup lang="ts">
import { findLayoutSection, type LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  page: LayoutPage
  section: string
}>()

const { t } = useI18n()
const toast = useToast()
const { setHidden } = useLayoutPreferences()

const name = computed(() => {
  const section = findLayoutSection(props.page, props.section)
  return section ? t(section.labelKey) : props.section
})
const label = computed(() => t('layout.hideSection', { section: name.value }))

function onHide() {
  const { page, section } = props
  const sectionName = name.value
  setHidden(page, section, true)
  toast.add({
    title: t('layout.hiddenToast', { section: sectionName }),
    description: t('layout.hiddenToastHint'),
    icon: 'i-lucide-eye-off',
    actions: [{
      label: t('layout.undo'),
      icon: 'i-lucide-undo-2',
      color: 'neutral',
      variant: 'outline',
      onClick: () => setHidden(page, section, false)
    }]
  })
}
</script>

<template>
  <UTooltip :text="label">
    <UButton
      icon="i-lucide-eye-off"
      color="neutral"
      variant="ghost"
      size="xs"
      class="relative z-10 text-dimmed hover:text-highlighted"
      :aria-label="label"
      @click.prevent.stop="onHide"
    />
  </UTooltip>
</template>
