<script setup lang="ts">
import { previewSections, type ItemPreview, type ItemPreviewLine } from '~/utils/itemPreview'
import type { ItemModKind } from '~/utils/itemText'

/** An item like in the game. Scrolls inside when its height is limited. */
const props = defineProps<{
  item: ItemPreview
  /** Address of the picture, see `useItemArt`. */
  art?: string
  /** GGG Trade category, decides the neutral icon when the picture does not load. */
  category: string
  /** Title of an item without name, base type and class. */
  untitled?: string
  /** Shown below the item, in front of the explanations of its marks. */
  notes?: string
  /** Only shows the picture with room for it on tall screens, the mods matter more. */
  optionalArt?: boolean
}>()
defineSlots<{
  /** Below the title, always in view. */
  head?: () => unknown
  /** Instead of an item without any lines. */
  empty?: () => unknown
  /** Between the item and the notes. */
  controls?: () => unknown
}>()

/** Keys of the editor rows that are pointed at, here or in the editor; see `rows` of the lines. */
const marked = defineModel<string[]>('marked', { default: () => [] })

const { t } = useI18n()

const titles = computed(() => {
  const { name, baseType, magicName, itemClass } = props.item
  const lines = (magicName ? [magicName] : [name, baseType]).filter(Boolean)
  return lines.length ? lines : [itemClass || props.untitled || '']
})
const showsClass = computed(() => Boolean(props.item.itemClass) && !titles.value.includes(props.item.itemClass))
const sections = computed(() => previewSections(props.item))
const hasLine = (check: (line: ItemPreviewLine) => boolean) => sections.value.some(section => section.some(check))
const hasSocketed = computed(() => hasLine(line => line.kind === 'rune'))
const FOUND_ICON = 'i-lucide-search'
const explanations = computed(() => [
  props.notes,
  hasLine(line => Boolean(line.tier)) ? t('item.card.noteTiers') : '',
  hasLine(line => !line.active) ? t('item.card.noteInactive') : ''
].filter(Boolean).join(' '))

/** Place of the line that is pointed at; then only this one is marked, not its neighbours in the same total. */
const pointed = ref('')
function isMarked(line: ItemPreviewLine, place: string): boolean {
  return pointed.value ? pointed.value === place : Boolean(line.rows?.some(key => marked.value.includes(key)))
}
function point(line: ItemPreviewLine, place: string) {
  if (!line.rows?.length) return
  pointed.value = place
  marked.value = line.rows
}
function leave() {
  if (!pointed.value) return
  pointed.value = ''
  marked.value = []
}
/** A long card scrolls to the marked line; the page itself stays where it is. */
const list = useTemplateRef<HTMLElement>('list')
watch(marked, () => {
  const box = list.value
  const line = pointed.value ? undefined : box?.querySelector<HTMLElement>('[data-marked]')
  if (!box || !line) return
  const above = line.getBoundingClientRect().top - box.getBoundingClientRect().top
  const below = line.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom
  if (above < 0) box.scrollTop += above - 12
  else if (below > 0) box.scrollTop += below + 12
}, { flush: 'post' })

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
  if (line === props.item.corrupted) return 'text-item-corrupted'
  // Values of the item itself; only mods have a kind.
  if (line.label || !line.kind) return 'text-white'
  return KIND_COLORS[line.kind] ?? 'text-item-mod'
}
</script>

<template>
  <!-- Always dark, like in the game. -->
  <div class="flex flex-col border border-item-frame/70 bg-black text-center font-serif text-[15px] lining-nums leading-[1.45]">
    <p
      class="shrink-0 border-b bg-linear-to-r from-transparent to-transparent px-4 py-2 text-lg leading-snug break-words"
      :class="TITLE_COLORS[item.rarity]"
    >
      <UIcon
        v-if="item.titleFound"
        :name="FOUND_ICON"
        class="size-4"
        role="img"
        :aria-label="t('item.card.found')"
      />
      <span
        v-for="line in titles"
        :key="line"
        class="block"
      >{{ line }}</span>
    </p>
    <slot name="head" />
    <div
      ref="list"
      class="min-h-0 overflow-y-auto px-4 py-3"
    >
      <div
        v-if="art"
        class="mb-2 h-36"
        :class="{ '[@media(max-height:67rem)]:hidden': optionalArt }"
      >
        <ItemArt
          :src="art"
          :category="category"
        />
      </div>
      <p
        v-if="showsClass"
        class="text-item-label"
      >
        {{ item.itemClass }}
      </p>
      <template
        v-for="(section, i) in sections"
        :key="i"
      >
        <div
          v-if="i > 0 || (showsClass && !item.properties.length)"
          class="mx-6 my-2 h-px bg-linear-to-r from-transparent via-item-frame to-transparent"
        />
        <p
          v-for="(line, j) in section"
          :key="j"
          class="-mx-2 rounded-sm px-2 break-words whitespace-pre-line transition-colors"
          :class="{ 'opacity-55': !line.active, 'bg-item-frame/50': isMarked(line, `${i}.${j}`), 'bg-item-normal/20 outline outline-item-normal/50': line.found }"
          :data-marked="isMarked(line, `${i}.${j}`) || undefined"
          @mouseenter="point(line, `${i}.${j}`)"
          @mouseleave="leave"
        >
          <UIcon
            v-if="line.found"
            :name="FOUND_ICON"
            class="mr-1.5 size-3 align-[-0.05em] text-item-normal"
            role="img"
            :aria-label="t('item.card.found')"
          /><span
            v-if="line.label"
            class="text-item-label"
          >{{ line.label }}: </span><span
            v-if="line.limit"
            class="mr-1 font-sans text-[11px] text-item-label"
          >{{ t(`item.card.limits.${line.limit}`) }}</span><UIcon
            v-if="line.kind === 'rune'"
            :name="SOCKET_ICON"
            class="mr-1.5 size-3 align-[-0.05em] text-item-rune"
            role="img"
            :aria-label="t('item.card.fromSocket')"
          /><span :class="valueColor(line)">{{ line.text }}</span>
          <span
            v-if="line.otherLimit"
            class="ml-0.5 font-sans text-[11px] text-item-label"
          >({{ t(`item.card.limits.${line.otherLimit.side}`) }} {{ line.otherLimit.value }})</span>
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
          >({{ t('item.card.notSearched') }})</span>
        </p>
      </template>
      <slot
        v-if="!sections.length"
        name="empty"
      />
    </div>
    <slot name="controls" />
    <p
      v-if="explanations || hasSocketed"
      class="shrink-0 border-t border-item-frame/40 px-4 py-2 font-sans text-xs text-item-label"
    >
      {{ explanations }}
      <span
        v-if="hasSocketed"
        class="block"
      >
        <UIcon
          :name="SOCKET_ICON"
          class="mr-0.5 size-3 align-[-0.1em] text-item-rune"
        />
        {{ t('item.card.noteSocketed') }}
      </span>
    </p>
  </div>
</template>
