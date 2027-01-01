<script setup lang="ts">
import { effectiveMinMatches, type ItemEditorState } from '~/utils/itemEditor'
import { hasUnsearched, searchedPreview, type PastedItem } from '~/utils/itemPreview'

/** The item of a search, with the weakest values it accepts. */
const props = defineProps<{
  state: ItemEditorState
  /** The item the search was made from, as long as it is known. */
  pasted?: PastedItem
  /** Next to the editor, which already has the picture. */
  onPage?: boolean
}>()

/** Keys of the editor rows that are pointed at, here or in the editor. */
const marked = defineModel<string[]>('marked', { default: () => [] })

const { t } = useI18n()
const { preview: full, art, isEmpty } = useItemPreview(() => props.state, () => props.pasted)
const { searchedOnly } = useItemCardPreference()
const filterable = computed(() => hasUnsearched(full.value))
const preview = computed(() => filterable.value && searchedOnly.value ? searchedPreview(full.value, props.state) : full.value)

const notes = computed(() => {
  const count = effectiveMinMatches(props.state)
  return [t('itemEditor.preview.note'), count ? t('itemEditor.preview.noteSome', { count }) : ''].filter(Boolean).join(' ')
})

/** The switch keeps its dark look on the black card. */
const DARK_SCOPE = 'dark'
</script>

<template>
  <ItemCard
    v-if="!isEmpty"
    v-model:marked="marked"
    :item="preview"
    :art="art"
    :category="state.category"
    :untitled="t('itemEditor.byHand')"
    :notes="notes"
    :optional-art="onPage"
  >
    <template #empty>
      <p class="py-2 text-item-label">
        {{ t('itemEditor.preview.nothingSearched') }}
      </p>
    </template>
    <template #controls>
      <div
        v-if="filterable"
        :class="DARK_SCOPE"
        class="flex shrink-0 justify-center border-t border-item-frame/40 px-4 py-2 font-sans"
      >
        <USwitch
          v-model="searchedOnly"
          size="xs"
          :label="t('itemEditor.preview.searchedOnly')"
          :ui="{ label: 'text-item-normal', base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
        />
      </div>
    </template>
  </ItemCard>
</template>
