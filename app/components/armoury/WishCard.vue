<script setup lang="ts">
import { effectiveMinMatches, type ItemEditorState } from '~/utils/itemEditor'
import { withLimits } from '~/utils/itemPreview'

/** What a wish asks for, framed so that nobody takes it for an item, also without colors. */
const props = defineProps<{ state: ItemEditorState }>()

const { t } = useI18n()
const { preview, art } = useItemPreview(() => props.state, () => undefined)
const item = computed(() => withLimits(preview.value, props.state))

const notes = computed(() => {
  const { corrupted, unmatched } = props.state
  const count = effectiveMinMatches(props.state)
  return [
    t('armoury.wish.note'),
    count ? t('itemEditor.preview.noteSome', { count }) : '',
    corrupted === 'no' ? t('armoury.wish.notCorrupted') : '',
    unmatched.length ? t('itemEditor.unmatched', { mods: unmatched.join(' · ') }) : ''
  ].filter(Boolean).join(' ')
})
</script>

<template>
  <div class="border-4 border-double border-primary bg-black">
    <p class="flex items-center justify-center gap-1.5 px-4 pt-2 pb-1.5 font-condensed text-xs font-semibold tracking-[0.1em] text-item-normal uppercase">
      <UIcon
        name="i-lucide-bookmark"
        class="size-3.5"
      />
      {{ t('armoury.wish.label') }}
    </p>
    <ItemCard
      :item="item"
      :art="art"
      :category="state.category"
      :untitled="t('armoury.wish.anyItem')"
      :notes="notes"
    />
  </div>
</template>
