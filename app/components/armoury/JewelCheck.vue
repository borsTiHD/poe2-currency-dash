<script setup lang="ts">
import type { WornItem } from '~/composables/useGearView'
import type { ItemEditorState } from '~/utils/itemEditor'

/** A wish for a jewel next to a worn one. Jewels have no slots, so the visitor chooses which. */
const props = defineProps<{
  search: ItemEditorState
  jewels: WornItem[]
  /** The wish is an item with exact values, not a search with limits. */
  exact?: boolean
}>()

const { t } = useI18n()
const NONE = 'none'
const chosen = ref(NONE)
const options = computed(() => [
  { value: NONE, label: t('armoury.check.noJewel') },
  ...props.jewels.map(({ entry, name }) => ({ value: entry.id, label: name }))
])
const source = computed(() => props.jewels.find(({ entry }) => entry.id === chosen.value)?.entry.source)
</script>

<template>
  <div v-if="jewels.length">
    <div class="border-b border-default p-4 sm:p-5">
      <FilterField
        :label="t('armoury.check.jewelLabel')"
        class="max-w-sm"
      >
        <USelect
          :model-value="source ? chosen : NONE"
          :items="options"
          value-key="value"
          label-key="label"
          class="w-full"
          @update:model-value="chosen = $event"
        />
      </FilterField>
    </div>
    <ArmouryWishCheck
      v-if="source?.kind === 'item'"
      :text="source.text"
      :search="search"
      :exact="exact"
    />
  </div>
</template>
