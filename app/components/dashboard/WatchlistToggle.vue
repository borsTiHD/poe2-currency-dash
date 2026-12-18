<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import { MAX_WATCHLIST_CATEGORIES, MAX_WATCHLIST_ENTRIES } from '~/utils/watchlist'

const props = withDefaults(defineProps<{
  type: ExchangeType
  id: string
  name: string
  image?: string
  size?: 'xs' | 'sm' | 'md'
}>(), { size: 'xs', image: undefined })

const { t } = useI18n()
const toast = useToast()
const watchlist = useWatchlist()

const active = computed(() => watchlist.has({ type: props.type, id: props.id }))
const label = computed(() => active.value
  ? t('watchlist.remove', { name: props.name })
  : t('watchlist.add', { name: props.name }))

function onToggle() {
  const result = watchlist.toggle({ type: props.type, id: props.id, name: props.name, image: props.image })
  if (result === 'limitEntries') {
    toast.add({ title: t('watchlist.limitTitle'), description: t('watchlist.limitEntries', { max: MAX_WATCHLIST_ENTRIES }), color: 'warning', icon: 'i-lucide-star' })
  } else if (result === 'limitCategories') {
    toast.add({ title: t('watchlist.limitTitle'), description: t('watchlist.limitCategories', { max: MAX_WATCHLIST_CATEGORIES }), color: 'warning', icon: 'i-lucide-star' })
  }
}
</script>

<template>
  <UTooltip :text="label">
    <UButton
      :icon="active ? 'i-lucide-star' : 'i-lucide-star-plus'"
      :color="active ? 'primary' : 'neutral'"
      :variant="active ? 'soft' : 'ghost'"
      :size="size"
      :aria-label="label"
      :aria-pressed="active"
      class="relative z-10"
      :class="active ? '' : 'text-dimmed'"
      @click.prevent.stop="onToggle"
    />
  </UTooltip>
</template>
