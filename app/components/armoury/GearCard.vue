<script setup lang="ts">
import { useCopiedItem } from '~/composables/useCopiedItem'
import { useGearSearch } from '~/composables/useGearSearch'
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useModTiers } from '~/composables/useModTiers'
import { markFound } from '~/utils/gearSearch'
import { tradeCategoryOf } from '~/utils/itemClasses'
import { itemAsPreview } from '~/utils/itemPreview'
import { isEditedItem, type GearSource } from '~/utils/gearStore'

/** Card of an entry: the item itself, or what a wish asks for. */
const props = defineProps<{
  source: GearSource
  /** An item somebody else has; the search of a wish is one anyway. */
  wish?: boolean
  /** Words the visitor searches for, their lines are marked. */
  words?: string[] | null
}>()

const { t } = useI18n()
const { data: tiers, load: loadTiers } = useModTiers()
const { load: loadArt, artOf } = useItemArt()
onMounted(() => {
  void loadTiers()
  void loadArt()
})

const { search, loaded, failed, load } = useGearSearch(() => props.source)
const copied = useCopiedItem(() => props.source.kind === 'item' ? props.source.text : undefined)
const isWish = computed(() => props.wish || props.source.kind === 'wish')
const isEdited = computed(() => isEditedItem(props.source))
const { labelName } = useGearStatTexts()
const item = computed(() => {
  const preview = copied.value && itemAsPreview(copied.value, tiers.value)
  return preview && props.words ? markFound(preview, props.words, labelName) : preview
})
</script>

<template>
  <ArmouryWishFrame v-if="isWish && (item || search)">
    <ItemCard
      v-if="copied && item"
      :item="item"
      :art="artOf(item)"
      :category="tradeCategoryOf(copied.item.itemClass) ?? ''"
    >
      <template
        v-if="isEdited"
        #head
      >
        <ArmouryEditedNote />
      </template>
    </ItemCard>
    <ArmouryWishCard
      v-else-if="search"
      :state="search"
      :words="words"
    />
  </ArmouryWishFrame>
  <ItemCard
    v-else-if="copied && item"
    :item="item"
    :art="artOf(item)"
    :category="tradeCategoryOf(copied.item.itemClass) ?? ''"
  >
    <template
      v-if="isEdited"
      #head
    >
      <ArmouryEditedNote />
    </template>
  </ItemCard>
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
