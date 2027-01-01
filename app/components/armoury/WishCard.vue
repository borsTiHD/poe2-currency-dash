<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { markFound } from '~/utils/gearSearch'
import { effectiveMinMatches, type ItemEditorState } from '~/utils/itemEditor'
import { withLimits } from '~/utils/itemPreview'

/** What the search of a wish asks for. */
const props = defineProps<{
  state: ItemEditorState
  /** Words the visitor searches for, their lines are marked. */
  words?: string[] | null
}>()

const { t } = useI18n()
const { preview, art } = useItemPreview(() => props.state, () => undefined)
const { labelName } = useGearStatTexts()
const item = computed(() => {
  const limited = withLimits(preview.value, props.state)
  return props.words ? markFound(limited, props.words, labelName) : limited
})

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
  <ItemCard
    :item="item"
    :art="art"
    :category="state.category"
    :untitled="t('armoury.wish.anyItem')"
    :notes="notes"
  />
</template>
