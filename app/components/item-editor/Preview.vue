<script setup lang="ts">
import type { ItemEditorState } from '~/utils/itemEditor'
import type { PastedItem } from '~/utils/itemPreview'

/** Picture of the item; pointing at it shows the item like in the game, with the values of the search. */
const props = defineProps<{
  state: ItemEditorState
  /** The item the search was made from, as long as it is known. */
  pasted?: PastedItem
  /** The page shows the card itself from `xl` up, so there it is only a picture. */
  cardOnPage?: boolean
}>()

const { t } = useI18n()
const { isEmpty, art } = useItemPreview(() => props.state, () => props.pasted)
/** The card depends on the browser; the server and the first render only show the box. */
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
})

/** Hover cards do not open on touch screens. */
const canHover = import.meta.client && window.matchMedia('(hover: hover)').matches
/** Next to the picture, or on narrow screens over the page, where the card needs the whole width. */
function placement() {
  return { side: window.innerWidth < 640 ? 'bottom' as const : 'right' as const, align: 'start' as const, collisionPadding: 12, prioritizePosition: true }
}
const boxClass = 'h-16 w-12 shrink-0 items-center justify-center border border-item-frame bg-item-slot p-1'
</script>

<template>
  <div
    v-if="!mounted && !isEmpty"
    class="flex"
    :class="boxClass"
  />
  <template v-else-if="!isEmpty">
    <div
      v-if="cardOnPage"
      class="hidden xl:flex"
      :class="boxClass"
    >
      <ItemEditorPreviewArt
        :src="art"
        :category="state.category"
      />
    </div>
    <UPopover
      :mode="canHover ? 'hover' : 'click'"
      :open-delay="100"
      :close-delay="100"
      :content="placement()"
      :ui="{ content: 'rounded-none bg-transparent ring-0' }"
    >
      <button
        type="button"
        class="flex cursor-help focus-visible:outline-2 focus-visible:outline-primary"
        :class="[boxClass, { 'xl:hidden': cardOnPage }]"
        :aria-label="t('itemEditor.preview.open')"
      >
        <ItemEditorPreviewArt
          :src="art"
          :category="state.category"
        />
      </button>
      <template #content>
        <ItemEditorPreviewCard
          :state="state"
          :pasted="pasted"
          class="max-h-[calc(100dvh-1.5rem)] w-[min(26rem,calc(100vw-1.5rem))] shadow-2xl"
        />
      </template>
    </UPopover>
  </template>
</template>
