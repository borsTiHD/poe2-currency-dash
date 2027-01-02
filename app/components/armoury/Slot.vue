<script setup lang="ts">
import type { WornItem } from '~/composables/useGearView'

/** One place for an item. */
const props = defineProps<{
  /** Name of the place. */
  label: string
  /** Shown while it is empty or its content has no picture. */
  icon: string
  /** The item, or the wish of a slot without one. */
  worn?: WornItem
  /** Wish next to the item. */
  wish?: WornItem
  /** Two-handed weapon that needs this hand, too. */
  heldBy?: WornItem
  selected?: boolean
  flashed?: boolean
  /** The character does not have what the item needs, so the game leaves it out. */
  unusable?: boolean
  /** Something about this item is worth a look. */
  noticed?: boolean
  /** Short name in the corner, e.g. of the weapon set. */
  badge?: string
  /** What fits the search; missing while nobody searches. `none` steps back. */
  search?: 'item' | 'wish' | 'none'
}>()

defineEmits<{ pick: [] }>()
const { t } = useI18n()

const FRAMES: Record<WornItem['rarity'], string> = {
  normal: 'border-item-normal/45 bg-item-slot',
  magic: 'border-item-magic/60 bg-item-slot',
  rare: 'border-item-rare/50 bg-item-slot',
  unique: 'border-item-unique/80 bg-item-slot'
}
const frame = computed(() => {
  // A double line and a bookmark, so it does not take colors to tell a wish from an item.
  if (props.worn) return [props.unusable ? 'border-error bg-item-slot' : FRAMES[props.worn.rarity], props.worn.isWish ? 'border-4 border-double' : props.unusable ? 'border-2' : 'border']
  return props.heldBy ? 'border border-item-frame/40 bg-item-surface' : 'border border-dashed border-item-frame/50 bg-item-surface'
})

/** Somebody searches, and what the slot shows is not it. */
const isDimmed = computed(() => props.search === 'none' || props.search === 'wish')

/** A wish for a class has no picture; the icon of the place says more than a neutral one. */
const pictured = computed(() => props.worn?.isWish && !props.worn.art ? undefined : props.worn ?? props.heldBy)

const description = computed(() => {
  const { worn, heldBy } = props
  const name = worn?.isWish ? t('armoury.wish.named', { name: worn.name }) : worn?.name
  const found = props.search === 'item' ? t('armoury.finder.hit') : props.search === 'wish' ? t('armoury.finder.wishHit') : ''
  const content = name ?? (heldBy ? t('armoury.heldBy', { name: heldBy.name }) : t('armoury.empty'))
  return [`${props.label}: ${content}`, props.unusable ? t('armoury.unusable.mark') : '', props.worn?.isEdited ? t('armoury.edit.note') : '', props.wish ? t('armoury.wish.beside', { name: props.wish.name }) : '', props.noticed ? t('armoury.noticed') : '', found].filter(Boolean).join('. ')
})
</script>

<template>
  <button
    type="button"
    class="relative flex min-h-0 min-w-0 cursor-pointer items-center justify-center transition-[border-color,box-shadow] hover:border-item-normal"
    :class="[frame, selected ? 'ring-2 ring-primary' : '', flashed ? 'motion-safe:animate-pulse ring-2 ring-item-rare' : '', search === 'item' ? 'outline-2 outline-item-normal' : '']"
    :aria-label="description"
    :aria-pressed="selected"
    :title="description"
    @click="$emit('pick')"
  >
    <span
      v-if="pictured"
      class="absolute inset-0 flex items-center justify-center p-[6%]"
      :class="[worn ? '' : 'opacity-30 grayscale', unusable ? 'opacity-60 grayscale' : '', isDimmed ? 'opacity-20 grayscale' : '']"
    >
      <ItemArt
        :src="pictured.art"
        :category="pictured.category"
      />
    </span>
    <UIcon
      v-else
      :name="icon"
      class="size-[45%] max-h-8 max-w-8"
      :class="[worn ? 'text-item-normal' : 'text-item-label/60', isDimmed ? 'opacity-30' : '']"
    />
    <span
      v-if="badge"
      class="absolute top-0 left-0 bg-item-surface/80 px-1 font-condensed text-[10px] leading-4 font-semibold text-item-normal"
      aria-hidden="true"
    >{{ badge }}</span>
    <span
      v-if="search === 'item' || search === 'wish'"
      class="absolute bottom-0 left-0 flex items-center bg-item-normal p-0.5 text-item-surface"
    >
      <UIcon
        name="i-lucide-search"
        class="size-3"
      />
      <UIcon
        v-if="search === 'wish'"
        name="i-lucide-bookmark"
        class="size-3"
      />
    </span>
    <span
      v-if="worn?.isWish || wish"
      class="absolute right-0 bottom-0 flex bg-item-surface/80 p-0.5"
    >
      <UIcon
        name="i-lucide-bookmark"
        class="size-3 text-item-normal"
      />
    </span>
    <span
      v-if="noticed || unusable || worn?.isEdited"
      class="absolute top-0 right-0 flex items-center gap-0.5 p-0.5"
      :class="{ 'bg-item-surface/80': unusable || worn?.isEdited }"
    >
      <UIcon
        v-if="unusable"
        name="i-lucide-ban"
        class="size-3.5 text-error"
      />
      <UIcon
        v-if="worn?.isEdited"
        name="i-lucide-pencil"
        class="size-3 text-item-normal"
      />
      <UIcon
        v-if="noticed"
        name="i-lucide-triangle-alert"
        class="size-3.5 text-item-rare"
      />
    </span>
  </button>
</template>
