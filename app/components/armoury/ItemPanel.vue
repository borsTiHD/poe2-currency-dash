<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useGearView'
import { BENCH, JEWELS, type GearPlace } from '~/utils/gearSlots'
import { cleanCost, type GearExtras } from '~/utils/gearStore'
import type { ItemEditorState } from '~/utils/itemEditor'
import type { TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** An entry with its searches and what the visitor noted about it. */
const props = defineProps<{
  worn: WornItem
  /** Search for it, as soon as it is known. */
  search: ItemEditorState | null
  league: string
  /** What the link of a wish asked for and is missing here. */
  leftOut?: TradeLinkLeftOut
  /** For items that are not worn: where they would go, and the names of what goes for them. */
  target?: { place: GearPlace, replaces: string }
  wishProblem: (state: ItemEditorState) => string | null
  /** Words the visitor searches for in the gear. */
  words?: string[] | null
}>()
const emit = defineEmits<{
  edit: [extras: GearExtras]
  wear: []
  /** Takes an item off, or no longer wishes for it. */
  bench: []
  /** Makes an item from the bench the wish of its slot. */
  wish: []
  /** Next to what is worn in its place. */
  compare: []
  remove: []
  saveWish: [state: ItemEditorState]
  dropWish: [state: ItemEditorState]
  closeLeftOut: []
  /** New text of the item, and the one that was changed. */
  saveItem: [text: string, before: string]
  dropItem: [text: string, before: string]
  resetItem: []
}>()
/** The side panel to adjust the search. */
const searching = defineModel<boolean>('searching', { required: true })
/** The side panel to change the item itself. */
const editing = defineModel<boolean>('editing', { required: true })

const { t } = useI18n()
const { placeName, costText } = useGearTexts()

/** Price of the item text. On own items it can also be the own asking price, so it is only a suggestion. */
const offered = computed(() => props.worn.entry.cost ? undefined : cleanCost(props.worn.item?.price))
const source = computed(() => props.worn.entry.source)
const isBenched = computed(() => props.worn.place === BENCH)
</script>

<template>
  <LayoutPanel :title="worn.isWish ? t('armoury.wish.panel', { place: placeName(worn.place) }) : placeName(worn.place)">
    <template #actions>
      <slot name="actions" />
    </template>
    <ItemEditorLeftOut
      v-if="leftOut"
      :parts="leftOut"
      class="rounded-none"
      @close="emit('closeLeftOut')"
    />
    <slot />
    <div class="@container p-4 sm:p-5">
      <div class="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
        <ArmouryGearCard
          :source="source"
          :wish="worn.isWish"
          :words="words"
          class="min-w-0 self-start"
        />
        <div class="min-w-0 space-y-5">
          <div
            v-if="target"
            class="space-y-2"
          >
            <UButton
              v-if="isBenched"
              icon="i-lucide-scale"
              class="w-full justify-center"
              @click="emit('compare')"
            >
              {{ t('armoury.bench.compare') }}
            </UButton>
            <UButton
              :color="isBenched ? 'neutral' : 'primary'"
              :variant="isBenched ? 'outline' : 'solid'"
              icon="i-lucide-check"
              class="w-full justify-center"
              @click="emit('wear')"
            >
              {{ target.replaces ? t('armoury.wish.wearInstead', { name: target.replaces }) : isBenched ? t('armoury.bench.wearAt', { place: placeName(target.place) }) : t('armoury.compare.wear') }}
            </UButton>
            <UButton
              v-if="isBenched && target.place !== JEWELS"
              color="neutral"
              variant="outline"
              icon="i-lucide-bookmark-plus"
              class="w-full justify-center"
              @click="emit('wish')"
            >
              {{ t('armoury.bench.wishAt', { place: placeName(target.place) }) }}
            </UButton>
          </div>
          <ArmouryItemChanges
            v-if="worn.isEdited && source.kind === 'item'"
            :source="source"
            @reset="emit('resetItem')"
          />
          <ArmouryItemActions
            :source="source"
            :search="search"
            :league="league"
          >
            <ArmourySearchEditor
              v-if="search"
              v-model:open="searching"
              :name="worn.name"
              :search="search"
              :league="league"
              :kind="!worn.isWish ? 'item' : source.kind === 'item' ? 'wishedItem' : 'wish'"
              :label="t('armoury.search.open')"
              icon="i-lucide-sliders-horizontal"
              :problem-of="wishProblem"
              @save="emit('saveWish', $event)"
              @drop="emit('dropWish', $event)"
            />
          </ArmouryItemActions>
          <ArmouryItemTextEditor
            v-if="source.kind === 'item' && worn.item"
            v-model:open="editing"
            :source="source"
            :name="worn.name"
            @save="(text, before) => emit('saveItem', text, before)"
            @drop="(text, before) => emit('dropItem', text, before)"
          />
          <div class="space-y-1.5">
            <ArmouryCostField
              :model-value="worn.entry.cost"
              @update:model-value="emit('edit', { cost: $event })"
            />
            <UButton
              v-if="offered"
              color="primary"
              variant="link"
              size="xs"
              class="px-0 text-left"
              @click="emit('edit', { cost: offered })"
            >
              {{ t('armoury.cost.take', { price: costText(offered) }) }}
            </UButton>
          </div>
          <ArmouryNoteField
            :model-value="worn.entry.note"
            @update:model-value="emit('edit', { note: $event })"
          />
          <div class="flex flex-wrap gap-2">
            <UButton
              v-if="source.kind === 'item' && !isBenched"
              color="neutral"
              variant="outline"
              size="sm"
              icon="i-lucide-archive"
              @click="emit('bench')"
            >
              {{ t('armoury.bench.put') }}
            </UButton>
            <UButton
              color="error"
              variant="outline"
              size="sm"
              icon="i-lucide-trash-2"
              @click="emit('remove')"
            >
              {{ t('armoury.remove') }}
            </UButton>
          </div>
        </div>
      </div>
    </div>
  </LayoutPanel>
</template>
