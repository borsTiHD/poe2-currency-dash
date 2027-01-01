<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useArmouryPage'
import { copyText } from '~/utils/clipboard'
import { cleanCost, type GearExtras } from '~/utils/gearStore'
import type { ItemEditorState } from '~/utils/itemEditor'
import { priceCheckSearch } from '~/utils/priceCheck'
import type { TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** An entry with its searches and what the visitor noted about it. */
const props = defineProps<{
  worn: WornItem
  /** Search for it, as soon as it is known. */
  search: ItemEditorState | null
  league: string
  /** What the link of a wish asked for and is missing here. */
  leftOut?: TradeLinkLeftOut
  /** Name of the item that goes when a wished item is put on. */
  replaces?: string
  wishProblem: (state: ItemEditorState) => string | null
  /** Words the visitor searches for in the gear. */
  words?: string[] | null
}>()
const emit = defineEmits<{
  edit: [extras: GearExtras]
  wear: []
  remove: []
  saveWish: [state: ItemEditorState]
  dropWish: [state: ItemEditorState]
  closeLeftOut: []
}>()
/** The side panel to adjust the search. */
const searching = defineModel<boolean>('searching', { required: true })

const { t } = useI18n()
const toast = useToast()
const { placeName, costText } = useGearTexts()

/** Price of the item text. On own items it can also be the own asking price, so it is only a suggestion. */
const offered = computed(() => props.worn.entry.cost ? undefined : cleanCost(props.worn.item?.price))
const source = computed(() => props.worn.entry.source)

async function copyItem() {
  if (source.value.kind !== 'item') return
  const copied = await copyText(source.value.text)
  toast.add(copied
    ? { title: t('armoury.copied'), color: 'success', icon: 'i-lucide-check' }
    : { title: t('item.gameSearch.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
}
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
          <UButton
            v-if="worn.isWish && source.kind === 'item'"
            icon="i-lucide-check"
            class="w-full justify-center"
            @click="emit('wear')"
          >
            {{ replaces ? t('armoury.wish.wearInstead', { name: replaces }) : t('armoury.compare.wear') }}
          </UButton>
          <section
            v-if="search || source.kind === 'item'"
            class="space-y-2"
            :aria-label="t('item.tradeLink.title')"
          >
            <template v-if="search">
              <ItemTradeButton
                :league="league"
                :search="priceCheckSearch(search)"
              />
              <ArmourySearchEditor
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
              <ItemGameSearch :state="search" />
            </template>
            <UButton
              v-if="source.kind === 'item'"
              color="neutral"
              variant="outline"
              icon="i-lucide-clipboard-copy"
              class="w-full justify-center"
              @click="copyItem"
            >
              {{ t('armoury.copy') }}
            </UButton>
            <p
              v-if="search"
              class="text-xs leading-5 text-muted"
            >
              {{ t('armoury.search.disclaimer') }}
            </p>
          </section>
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
  </LayoutPanel>
</template>
