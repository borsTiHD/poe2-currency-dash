<script setup lang="ts">
import type { WornItem } from '~/composables/useArmouryPage'

/** One place for an item. */
const props = defineProps<{
  /** Name of the place. */
  label: string
  /** Shown while it is empty. */
  icon: string
  worn?: WornItem
  /** Two-handed weapon that needs this hand, too. */
  heldBy?: WornItem
  selected?: boolean
  flashed?: boolean
  /** Something about this item is worth a look. */
  noticed?: boolean
  /** Short name in the corner, e.g. of the weapon set. */
  badge?: string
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
  if (props.worn) return FRAMES[props.worn.rarity]
  return props.heldBy ? 'border-item-frame/40 bg-black' : 'border-dashed border-item-frame/50 bg-black'
})

const description = computed(() => {
  const content = props.worn?.name ?? (props.heldBy ? t('armoury.heldBy', { name: props.heldBy.name }) : t('armoury.empty'))
  return [`${props.label}: ${content}`, props.noticed ? t('armoury.noticed') : ''].filter(Boolean).join('. ')
})
</script>

<template>
  <button
    type="button"
    class="relative flex min-h-0 min-w-0 cursor-pointer items-center justify-center border transition-[border-color,box-shadow] hover:border-item-normal"
    :class="[frame, selected ? 'ring-2 ring-primary' : '', flashed ? 'motion-safe:animate-pulse ring-2 ring-item-rare' : '']"
    :aria-label="description"
    :aria-pressed="selected"
    :title="description"
    @click="$emit('pick')"
  >
    <span
      v-if="worn || heldBy"
      class="absolute inset-0 flex items-center justify-center p-[6%]"
      :class="worn ? '' : 'opacity-30 grayscale'"
    >
      <ItemArt
        :src="(worn ?? heldBy)!.art"
        :category="(worn ?? heldBy)!.category"
      />
    </span>
    <UIcon
      v-else
      :name="icon"
      class="size-[45%] max-h-8 max-w-8 text-item-label/60"
    />
    <span
      v-if="badge"
      class="absolute top-0 left-0 bg-black/70 px-1 font-condensed text-[10px] leading-4 font-semibold text-item-normal"
      aria-hidden="true"
    >{{ badge }}</span>
    <UIcon
      v-if="noticed"
      name="i-lucide-triangle-alert"
      class="absolute top-0.5 right-0.5 size-3.5 text-item-rare"
    />
  </button>
</template>
