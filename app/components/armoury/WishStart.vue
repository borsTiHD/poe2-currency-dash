<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WishStart } from '~/composables/useArmouryPage'
import type { GearPlace } from '~/utils/gearSlots'
import type { ItemEditorState } from '~/utils/itemEditor'

/** Ways to a wish for a place that has none. Next to an item it was asked for and can be closed again. */
const props = defineProps<{
  place: GearPlace
  /** An item is there. */
  isWorn: boolean
  /** Searches it can start with; `item` is missing without an item. */
  starts: Partial<Record<WishStart, ItemEditorState>>
  league: string
  wishProblem: (state: ItemEditorState) => string | null
}>()
const emit = defineEmits<{ create: [state: ItemEditorState], drop: [state: ItemEditorState], close: [] }>()
/** The start that is open in the side panel. */
const open = defineModel<string | null>('open', { required: true })
/** The next pasted item becomes the wish. */
const awaitsItem = defineModel<boolean>('awaitsItem', { required: true })

const { t } = useI18n()
const { placeName } = useGearTexts()

const BUTTONS: Array<{ start: WishStart, icon: string }> = [
  { start: 'item', icon: 'i-lucide-bookmark-plus' },
  { start: 'blank', icon: 'i-lucide-square-pen' }
]
const buttons = computed(() => BUTTONS.flatMap(button => props.starts[button.start] ? [{ ...button, search: props.starts[button.start]! }] : []))
</script>

<template>
  <LayoutPanel :title="t('armoury.wish.panel', { place: placeName(place) })">
    <template
      v-if="isWorn"
      #actions
    >
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        :aria-label="t('armoury.wish.close')"
        @click="emit('close')"
      />
    </template>
    <div class="@container space-y-3 p-4 sm:p-5">
      <p class="text-sm">
        {{ t(place === 'jewels' ? 'armoury.wish.startJewel' : isWorn ? 'armoury.wish.start' : 'armoury.wish.startEmpty') }}
      </p>
      <div class="grid gap-2 @md:grid-cols-2 @xl:grid-cols-3">
        <ArmourySearchEditor
          v-for="{ start, icon, search } in buttons"
          :key="start"
          kind="new"
          :open="open === start"
          :name="placeName(place)"
          :search="search"
          :league="league"
          :label="t(`armoury.wish.from.${start}`)"
          :icon="icon"
          :problem-of="wishProblem"
          @update:open="open = $event ? start : null"
          @save="emit('create', $event)"
          @drop="emit('drop', $event)"
        />
        <UButton
          v-if="place !== 'jewels'"
          :color="awaitsItem ? 'primary' : 'neutral'"
          :variant="awaitsItem ? 'solid' : 'outline'"
          icon="i-lucide-clipboard-paste"
          :aria-pressed="awaitsItem"
          class="w-full justify-center"
          @click="awaitsItem = !awaitsItem"
        >
          {{ t('armoury.wish.from.copied') }}
        </UButton>
      </div>
      <p
        role="status"
        class="text-sm empty:hidden"
      >
        {{ awaitsItem ? t('armoury.wish.awaitsItem') : '' }}
      </p>
      <p class="text-xs leading-5 text-muted">
        {{ t('armoury.wish.startLink') }}
      </p>
    </div>
  </LayoutPanel>
</template>
