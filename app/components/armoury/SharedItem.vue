<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useGearView'
import { cleanCost } from '~/utils/gearStore'
import type { ItemEditorState } from '~/utils/itemEditor'

/** An entry of somebody else's set: its card, the searches for it and what was shared with it. Nothing can be changed. */
const props = defineProps<{
  worn: WornItem
  search: ItemEditorState | null
  league: string
  words?: string[] | null
}>()

const { t } = useI18n()
const { placeName, costText } = useGearTexts()
const price = computed(() => cleanCost(props.worn.item?.price))
</script>

<template>
  <LayoutPanel :title="worn.isWish ? t('armoury.wish.panel', { place: placeName(worn.place) }) : placeName(worn.place)">
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <slot name="actions" />
        <ArmouryItemMenu
          :source="worn.entry.source"
          :search="search"
        />
      </div>
    </template>
    <slot />
    <div class="@container p-4 sm:p-5">
      <div class="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
        <ArmouryGearCard
          :source="worn.entry.source"
          :wish="worn.isWish"
          :words="words"
          class="min-w-0 self-start"
        />
        <div class="min-w-0 space-y-5">
          <ArmouryItemTrade
            v-if="search"
            :search="search"
            :league="league"
          />
          <dl
            v-if="worn.entry.cost || price || worn.entry.note"
            class="space-y-3 text-sm"
          >
            <div v-if="worn.entry.cost">
              <dt class="font-medium text-highlighted">
                {{ t('armoury.cost.label') }}
              </dt>
              <dd>{{ costText(worn.entry.cost) }}</dd>
            </div>
            <div v-if="price">
              <dt class="font-medium text-highlighted">
                {{ t('armoury.shared.price') }}
              </dt>
              <dd>{{ costText(price) }}</dd>
            </div>
            <div v-if="worn.entry.note">
              <dt class="font-medium text-highlighted">
                {{ t('armoury.note.label') }}
              </dt>
              <dd class="break-words whitespace-pre-line">
                {{ worn.entry.note }}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  </LayoutPanel>
</template>
