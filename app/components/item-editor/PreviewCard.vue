<script setup lang="ts">
import { effectiveMinMatches, type ItemEditorState } from '~/utils/itemEditor'
import type { ItemPreview, ItemPreviewLine, PastedItem } from '~/utils/itemPreview'
import type { ItemModKind } from '~/utils/itemText'

/** The item like in the game, with the weakest values the search accepts. Scrolls inside when its height is limited. */
const props = defineProps<{
  state: ItemEditorState
  /** The item the search was made from, as long as it is known. */
  pasted?: PastedItem
  /** Next to the editor, which already has the picture: only with room for it on tall screens, the mods matter more. */
  onPage?: boolean
}>()

const { t } = useI18n()
const { preview, art, isEmpty } = useItemPreview(() => props.state, () => props.pasted)

const titles = computed(() => {
  const { name, baseType, itemClass } = preview.value
  const lines = [name, baseType].filter(Boolean)
  return lines.length ? lines : [itemClass || t('itemEditor.byHand')]
})
const sections = computed(() => [preview.value.properties, preview.value.requirements, ...preview.value.mods, preview.value.corrupted ? [preview.value.corrupted] : []]
  .filter(section => section.length > 0))
const hasInactive = computed(() => sections.value.some(section => section.some(line => !line.active)))
const hasTiers = computed(() => sections.value.some(section => section.some(line => line.tier)))
const hasSocketed = computed(() => sections.value.some(section => section.some(line => line.kind === 'rune')))
const notes = computed(() => {
  const count = effectiveMinMatches(props.state)
  return [
    t('itemEditor.preview.note'),
    count ? t('itemEditor.preview.noteSome', { count }) : '',
    hasTiers.value ? t('itemEditor.preview.noteTiers') : '',
    hasInactive.value ? t('itemEditor.preview.noteInactive') : ''
  ].filter(Boolean).join(' ')
})

/** Stands for a socket and marks the mods that come from one. */
const SOCKET_ICON = 'i-lucide-circle-dot'
/** Items have fewer; a number typed by hand can be higher. */
const MAX_SOCKET_ICONS = 8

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
  <!-- Always dark, like in the game. -->
  <div
    v-if="!isEmpty"
    class="flex flex-col border border-item-frame/70 bg-black text-center font-serif text-[15px] lining-nums leading-[1.45]"
  >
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
        :class="{ '[@media(max-height:67rem)]:hidden': onPage }"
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
          >{{ line.label }}: </span><UIcon
            v-if="line.kind === 'rune'"
            :name="SOCKET_ICON"
            class="mr-1.5 size-3 align-[-0.05em] text-item-rune"
            role="img"
            :aria-label="t('itemEditor.preview.fromSocket')"
          /><span :class="valueColor(line)">{{ line.text }}</span>
          <span
            v-if="line.sockets && line.sockets <= MAX_SOCKET_ICONS"
            class="ml-1.5 inline-flex gap-1 align-[-0.1em] text-item-rune"
            aria-hidden="true"
          >
            <UIcon
              v-for="n in line.sockets"
              :key="n"
              :name="SOCKET_ICON"
              class="size-3.5"
            />
          </span>
          <span
            v-if="line.tier"
            class="ml-0.5 font-sans text-[11px] whitespace-nowrap text-item-label"
          >{{ ` T${line.tier}` }}</span>
          <span
            v-if="!line.active"
            class="sr-only"
          >({{ t('itemEditor.preview.notSearched') }})</span>
        </p>
      </template>
    </div>
    <p class="shrink-0 border-t border-item-frame/40 px-4 py-2 font-sans text-xs text-item-label">
      {{ notes }}
      <span
        v-if="hasSocketed"
        class="block"
      >
        <UIcon
          :name="SOCKET_ICON"
          class="mr-0.5 size-3 align-[-0.1em] text-item-rune"
        />
        {{ t('itemEditor.preview.noteSocketed') }}
      </span>
    </p>
  </div>
</template>
