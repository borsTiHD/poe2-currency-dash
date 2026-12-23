<script setup lang="ts">
import type { useItemPicker } from '~/composables/useItemPicker'
import { searchItems } from '~/utils/itemSearch'
import type { DashboardItem } from '~/utils/dashboardItems'

/** Multi select over the items of all categories (`useItemPicker`); the model holds item ids. */
const props = defineProps<{
  picker: ReturnType<typeof useItemPicker>
  /** Selected items, listed first and shown even when the search does not know them. */
  items: DashboardItem[]
  placeholder: string
  label: string
}>()

const model = defineModel<string[]>({ required: true })
const { t } = useI18n()
const search = ref('')
const open = ref(false)

const loading = computed(() => props.picker.loading.value)
const options = computed(() => {
  const selected = new Set(props.items.map(item => item.id))
  const known = new Map(props.picker.options.value.map(option => [option.itemId, option]))
  const toOption = (id: string, name: string, image?: string, description?: string) => ({
    label: name,
    value: id,
    description,
    avatar: image ? { src: image, alt: name, loading: 'lazy' as const } : undefined
  })
  return [
    ...props.items.map((item) => {
      const option = known.get(item.id)
      const name = option?.label ?? item.name ?? item.id
      return toOption(item.id, name, option?.image ?? item.image, option?.description ?? t(`categories.${item.type}`))
    }),
    ...[...known.values()]
      .filter(option => !selected.has(option.itemId))
      .map(option => toOption(option.itemId, option.label, option.image, option.description))
  ]
})
const visibleOptions = computed(() => searchItems(options.value, search.value))
const emptyText = computed(() => {
  if (loading.value) return t('portfolio.itemsLoading')
  if (props.picker.error.value) return t('portfolio.itemsError')
  if (search.value) return t('portfolio.itemsNoMatch', { term: search.value })
  return t('portfolio.itemsEmpty')
})

watch(open, (value) => {
  if (value) markUsed()
})

function markUsed() {
  const { used } = props.picker
  used.value = true
}
</script>

<template>
  <USelectMenu
    v-model="model"
    v-model:open="open"
    v-model:search-term="search"
    :items="visibleOptions"
    value-key="value"
    label-key="label"
    multiple
    ignore-filter
    virtualize
    :reset-search-term-on-select="false"
    icon="i-lucide-plus"
    :loading="loading"
    :placeholder="placeholder"
    :search-input="{ placeholder: t('portfolio.itemSearch') }"
    :aria-label="label"
  >
    <template #default>
      <span class="truncate text-dimmed">{{ placeholder }}</span>
    </template>
    <template #empty>
      {{ emptyText }}
    </template>
  </USelectMenu>
</template>
