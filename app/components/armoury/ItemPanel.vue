<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useArmouryPage'
import { cleanCost, type GearExtras } from '~/utils/gearStore'

/** A worn item with what the visitor noted about it. */
const props = defineProps<{ worn: WornItem }>()
const emit = defineEmits<{ edit: [extras: GearExtras], remove: [] }>()

const { t } = useI18n()
const { placeName, costText } = useGearTexts()

/** Price of the item text. On own items it can also be the own asking price, so it is only a suggestion. */
const offered = computed(() => props.worn.entry.cost ? undefined : cleanCost(props.worn.item?.price))
const source = computed(() => props.worn.entry.source)
</script>

<template>
  <LayoutPanel :title="placeName(worn.place)">
    <div class="@container p-4 sm:p-5">
      <div class="grid gap-5 @2xl:grid-cols-[minmax(0,1fr)_16rem]">
        <ArmouryItemText
          v-if="worn.item && source.kind === 'item'"
          :text="source.text"
          class="min-w-0"
        />
        <UAlert
          v-else
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          :description="t('armoury.unreadableHelp')"
        />
        <div class="min-w-0 space-y-4">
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
