<script setup lang="ts">
import { findItemArt } from '~~/shared/utils/itemArt'
import { effectiveMinMatches, type ItemEditorState } from '~/utils/itemEditor'
import { buildItemPreview, type ItemPreview, type ItemPreviewLine } from '~/utils/itemPreview'
import type { ItemModKind, ParsedItemText } from '~/utils/itemText'
import type { ModMatchResult } from '~/utils/tradeStatMatch'

/** Picture of the item; pointing at it shows the item like in the game, with the values of the search. */
const props = defineProps<{
  state: ItemEditorState
  /** The item the search was made from, as long as it is known. */
  pasted?: { item: ParsedItemText, mods: ModMatchResult }
}>()

const { t } = useI18n()
const { table, load, urlOf } = useItemArt()
/** The card depends on the browser; the server and the first render only show the box. */
const mounted = ref(false)
onMounted(() => {
  mounted.value = true
  void load()
})

const preview = computed(() => buildItemPreview(props.state, props.pasted))
const isEmpty = computed(() => !preview.value.name && !preview.value.baseType && !preview.value.itemClass && !preview.value.mods.length && !preview.value.properties.length)
const art = computed(() => {
  const { name, baseType, rarity } = preview.value
  const path = table.value ? findItemArt(table.value, { name, baseType, unique: rarity === 'unique' }) : undefined
  return path ? urlOf(path) : undefined
})
const titles = computed(() => {
  const { name, baseType, itemClass } = preview.value
  const lines = [name, baseType].filter(Boolean)
  return lines.length ? lines : [itemClass || t('itemEditor.byHand')]
})
const sections = computed(() => [preview.value.properties, preview.value.requirements, ...preview.value.mods, preview.value.corrupted ? [preview.value.corrupted] : []]
  .filter(section => section.length > 0))
const hasInactive = computed(() => sections.value.some(section => section.some(line => !line.active)))
const minMatches = computed(() => effectiveMinMatches(props.state))

/** Hover cards do not open on touch screens. */
const canHover = import.meta.client && window.matchMedia('(hover: hover)').matches
/** Next to the picture, or on narrow screens over the page, where the card needs the whole width. */
function placement() {
  return { side: window.innerWidth < 640 ? 'bottom' as const : 'right' as const, align: 'start' as const, collisionPadding: 12, prioritizePosition: true }
}

const TITLE_COLORS: Record<ItemPreview['rarity'], string> = {
  normal: 'border-item-normal/40 via-item-normal/25 text-item-normal',
  magic: 'border-item-magic/40 via-item-magic/25 text-item-magic',
  rare: 'border-item-rare/40 via-item-rare/25 text-item-rare',
  unique: 'border-item-unique/50 via-item-unique/30 text-item-unique'
}
const KIND_COLORS: Partial<Record<ItemModKind, string>> = {
  enchant: 'text-item-enchant',
  rune: 'text-item-rune',
  crafted: 'text-item-crafted',
  fractured: 'text-item-fractured',
  desecrated: 'text-item-desecrated'
}

function valueColor(line: ItemPreviewLine): string {
  if (line === preview.value.corrupted) return 'text-item-corrupted'
  if (line.label) return 'text-white'
  return (line.kind && KIND_COLORS[line.kind]) ?? 'text-item-mod'
}
</script>

<template>
  <div
    v-if="!mounted && !isEmpty"
    class="h-16 w-12 shrink-0 border border-item-frame bg-item-slot"
  />
  <UPopover
    v-else-if="!isEmpty"
    :mode="canHover ? 'hover' : 'click'"
    :open-delay="100"
    :close-delay="100"
    :content="placement()"
    :ui="{ content: 'rounded-none bg-transparent ring-0' }"
  >
    <button
      type="button"
      class="flex h-16 w-12 shrink-0 cursor-help items-center justify-center border border-item-frame bg-item-slot p-1 focus-visible:outline-2 focus-visible:outline-primary"
      :aria-label="t('itemEditor.preview.open')"
    >
      <ItemEditorPreviewArt
        :src="art"
        :category="state.category"
      />
    </button>
    <template #content>
      <!-- Always dark, like in the game. -->
      <div class="flex max-h-[calc(100dvh-1.5rem)] w-[min(26rem,calc(100vw-1.5rem))] flex-col border border-item-frame/70 bg-black text-center font-serif text-[15px] lining-nums leading-[1.45] shadow-2xl">
        <p
          class="shrink-0 border-b bg-linear-to-r from-transparent to-transparent px-4 py-2 text-lg leading-snug break-words"
          :class="TITLE_COLORS[preview.rarity]"
        >
          <span
            v-for="line in titles"
            :key="line"
            class="block"
          >{{ line }}</span>
        </p>
        <div class="min-h-0 overflow-y-auto px-4 py-3">
          <div
            v-if="art"
            class="mb-2 h-36"
          >
            <ItemEditorPreviewArt
              :src="art"
              :category="state.category"
            />
          </div>
          <p
            v-if="preview.itemClass && !titles.includes(preview.itemClass)"
            class="text-item-label"
          >
            {{ preview.itemClass }}
          </p>
          <template
            v-for="(section, i) in sections"
            :key="i"
          >
            <div
              v-if="i > 0 || !preview.properties.length"
              class="mx-6 my-2 h-px bg-linear-to-r from-transparent via-item-frame to-transparent"
            />
            <p
              v-for="(line, j) in section"
              :key="j"
              class="break-words whitespace-pre-line"
              :class="{ 'opacity-55': !line.active }"
            >
              <span
                v-if="line.label"
                class="text-item-label"
              >{{ line.label }}: </span><span :class="valueColor(line)">{{ line.text }}</span>
              <span
                v-if="!line.active"
                class="sr-only"
              >({{ t('itemEditor.preview.notSearched') }})</span>
            </p>
          </template>
        </div>
        <p class="shrink-0 border-t border-item-frame/40 px-4 py-2 font-sans text-xs text-item-label">
          {{ t('itemEditor.preview.note') }}
          <template v-if="minMatches">
            {{ t('itemEditor.preview.noteSome', { count: minMatches }) }}
          </template>
          <template v-if="hasInactive">
            {{ t('itemEditor.preview.noteInactive') }}
          </template>
        </p>
      </div>
    </template>
  </UPopover>
</template>
