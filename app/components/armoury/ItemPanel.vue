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
  /** Makes an item from the bench a wish. */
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
/** Then the comparison is the main thing to do. A wished jewel has no slot that shows what it is for. */
const comparable = computed(() => Boolean(props.target) && (isBenched.value || props.worn.place === JEWELS))
</script>

<template>
  <LayoutPanel :title="worn.isWish ? t('armoury.wish.panel', { place: placeName(worn.place) }) : placeName(worn.place)">
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <slot name="actions" />
        <ArmouryItemTextEditor
          v-if="source.kind === 'item' && worn.item"
          v-model:open="editing"
          :source="source"
          :name="worn.name"
          @save="(text, before) => emit('saveItem', text, before)"
          @drop="(text, before) => emit('dropItem', text, before)"
        />
        <ArmouryItemMenu
          :source="source"
          :search="search"
        />
      </div>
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
            v-if="comparable || search"
            class="space-y-2"
          >
            <UButton
              v-if="comparable"
              size="lg"
              icon="i-lucide-scale"
              class="w-full justify-center"
              @click="emit('compare')"
            >
              {{ t('armoury.bench.compare') }}
            </UButton>
            <ArmouryItemTrade
              v-if="search"
              :search="search"
              :league="league"
              :secondary="comparable"
            >
              <ArmourySearchEditor
                v-if="!worn.isWish"
                v-model:open="searching"
                kind="item"
                :name="worn.name"
                :search="search"
                :league="league"
                :label="t('armoury.search.open')"
                icon="i-lucide-sliders-horizontal"
                compact
              />
            </ArmouryItemTrade>
            <!-- What is changed here can be kept, so it is more than a detail of the button above. -->
            <ArmourySearchEditor
              v-if="search && worn.isWish"
              v-model:open="searching"
              :kind="source.kind === 'item' ? 'wishedItem' : 'wish'"
              :name="worn.name"
              :search="search"
              :league="league"
              :label="t('armoury.search.openWish')"
              icon="i-lucide-sliders-horizontal"
              :problem-of="wishProblem"
              @save="emit('saveWish', $event)"
              @drop="emit('dropWish', $event)"
            />
          </div>
          <ArmouryItemChanges
            v-if="worn.isEdited && source.kind === 'item'"
            :source="source"
            @reset="emit('resetItem')"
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
              v-if="target"
              color="neutral"
              variant="outline"
              icon="i-lucide-check"
              class="w-full justify-center"
              @click="emit('wear')"
            >
              {{ target.replaces ? t('armoury.wish.wearInstead', { name: target.replaces }) : isBenched ? t('armoury.bench.wearAt', { place: placeName(target.place) }) : t('armoury.compare.wear') }}
            </UButton>
            <UButton
              v-if="target && isBenched"
              color="neutral"
              variant="outline"
              icon="i-lucide-bookmark-plus"
              class="w-full justify-center"
              @click="emit('wish')"
            >
              {{ t('armoury.bench.wishAt', { place: placeName(target.place) }) }}
            </UButton>
            <UButton
              v-if="source.kind === 'item' && !isBenched"
              color="neutral"
              variant="outline"
              icon="i-lucide-archive"
              class="flex-1 justify-center"
              @click="emit('bench')"
            >
              {{ t('armoury.bench.put') }}
            </UButton>
            <UButton
              color="error"
              variant="outline"
              icon="i-lucide-trash-2"
              class="flex-1 justify-center"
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
