<script setup lang="ts">
import { useCopiedItem } from '~/composables/useCopiedItem'
import { useGearSearch } from '~/composables/useGearSearch'
import { useModTiers } from '~/composables/useModTiers'
import { tradeCategoryOf } from '~/utils/itemClasses'
import { itemAsPreview } from '~/utils/itemPreview'
import type { GearSource } from '~/utils/gearStore'

/** Card of an entry: the item itself, or what a wish asks for. */
const props = defineProps<{ source: GearSource }>()

const { t } = useI18n()
const { data: tiers, load: loadTiers } = useModTiers()
const { load: loadArt, artOf } = useItemArt()
onMounted(() => {
  void loadTiers()
  void loadArt()
})

const { search, loaded, failed, load } = useGearSearch(() => props.source)
const copied = useCopiedItem(() => props.source.kind === 'item' ? props.source.text : undefined)
const item = computed(() => copied.value && itemAsPreview(copied.value, tiers.value))
</script>

<template>
  <ItemCard
    v-if="copied && item"
    :item="item"
    :art="artOf(item)"
    :category="tradeCategoryOf(copied.item.itemClass) ?? ''"
  />
  <ArmouryWishCard
    v-else-if="source.kind === 'wish' && search"
    :state="search"
  />
  <UAlert
    v-else-if="loaded"
    color="warning"
    variant="subtle"
    icon="i-lucide-triangle-alert"
    :description="t('armoury.unreadableHelp')"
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
