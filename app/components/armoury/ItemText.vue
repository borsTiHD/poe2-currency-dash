<script setup lang="ts">
import { useCopiedItem } from '~/composables/useCopiedItem'
import { useModTiers } from '~/composables/useModTiers'
import { useTradeStats } from '~/composables/useTradeStats'
import { tradeCategoryOf } from '~/utils/itemClasses'
import { itemAsPreview } from '~/utils/itemPreview'

/** Card of an item from its text. */
const props = defineProps<{ text: string }>()

const { t } = useI18n()
const { failed, load } = useTradeStats()
const { data: tiers, load: loadTiers } = useModTiers()
const { load: loadArt, artOf } = useItemArt()
onMounted(() => {
  void load()
  void loadTiers()
  void loadArt()
})

const copied = useCopiedItem(() => props.text)
const preview = computed(() => copied.value && itemAsPreview(copied.value, tiers.value))
</script>

<template>
  <ItemCard
    v-if="copied && preview"
    :item="preview"
    :art="artOf(preview)"
    :category="tradeCategoryOf(copied.item.itemClass) ?? ''"
  />
  <UAlert
    v-else-if="failed"
    color="error"
    variant="subtle"
    icon="i-lucide-circle-alert"
    :description="t('itemEditor.statsFailed')"
    :actions="[{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => void load() }]"
  />
  <USkeleton
    v-else
    class="h-96 w-full"
  />
</template>
