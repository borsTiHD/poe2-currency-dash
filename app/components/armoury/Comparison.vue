<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useArmouryPage'
import type { GearSlotId } from '~/utils/gearSlots'
import { cleanCost, type GearCost } from '~/utils/gearStore'
import type { ItemTextPrice } from '~/utils/itemText'
import { scrollToElement } from '~/utils/scroll'

/** A pasted item next to the one that is worn in its place. */
const props = defineProps<{
  text: string
  price?: ItemTextPrice
  /** Place to compare with; all places the item fits into are in `options`. */
  place: GearSlotId
  options: GearSlotId[]
  /** Missing when the chosen place is free. */
  worn?: WornItem
  taken: GearSlotId[]
}>()
const emit = defineEmits<{ 'update:place': [place: GearSlotId], 'wear': [cost?: GearCost], 'cancel': [] }>()

const { t } = useI18n()
const { placeName, costText } = useGearTexts()

const offered = computed(() => cleanCost(props.price))
/** Off until the visitor wants it: on own items the price is the own asking price. */
const takesPrice = ref(false)
const panel = useTemplateRef<HTMLElement>('panel')

/** The decision is below the slots on small screens. */
async function show() {
  takesPrice.value = false
  await nextTick()
  panel.value?.focus({ preventScroll: true })
  scrollToElement(panel.value)
}
onMounted(show)
watch(() => props.text, show)
</script>

<template>
  <div
    ref="panel"
    tabindex="-1"
    role="region"
    :aria-label="t('armoury.compare.title')"
    class="scroll-mt-28 focus-visible:outline-none"
  >
    <LayoutPanel
      accent
      :title="t('armoury.compare.title')"
      :subtitle="worn ? t('armoury.compare.taken', { place: placeName(place) }) : t('armoury.compare.free', { place: placeName(place) })"
    >
      <div class="@container space-y-4 p-4 sm:p-5">
        <div
          v-if="options.length > 1"
          role="group"
          :aria-label="t('armoury.compare.place')"
          class="flex flex-wrap gap-1.5"
        >
          <UButton
            v-for="option in options"
            :key="option"
            size="sm"
            :color="option === place ? 'primary' : 'neutral'"
            :variant="option === place ? 'solid' : 'outline'"
            :aria-pressed="option === place"
            @click="emit('update:place', option)"
          >
            {{ taken.includes(option) ? placeName(option) : t('armoury.compare.freeOption', { place: placeName(option) }) }}
          </UButton>
        </div>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div class="flex gap-2">
            <UButton
              icon="i-lucide-check"
              @click="emit('wear', takesPrice ? offered : undefined)"
            >
              {{ worn ? t('armoury.compare.replace') : t('armoury.compare.wear') }}
            </UButton>
            <UButton
              color="neutral"
              variant="outline"
              @click="emit('cancel')"
            >
              {{ t('common.cancel') }}
            </UButton>
          </div>
          <UCheckbox
            v-if="offered"
            v-model="takesPrice"
            :label="t('armoury.cost.takeOnWear', { price: costText(offered) })"
          />
        </div>

        <div class="grid gap-4 @lg:grid-cols-2">
          <section
            v-if="worn"
            class="min-w-0 space-y-2"
          >
            <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
              {{ t('armoury.compare.worn') }}
            </h3>
            <ArmouryItemText
              v-if="worn.item && worn.entry.source.kind === 'item'"
              :text="worn.entry.source.text"
            />
            <p
              v-else
              class="text-sm text-muted"
            >
              {{ t('armoury.unreadableHelp') }}
            </p>
            <p
              v-if="worn.entry.cost"
              class="text-xs text-muted"
            >
              {{ t('armoury.cost.label') }}: {{ costText(worn.entry.cost) }}
            </p>
          </section>
          <section class="min-w-0 space-y-2">
            <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
              {{ t('armoury.compare.new') }}
            </h3>
            <ArmouryItemText :text="text" />
          </section>
        </div>
      </div>
    </LayoutPanel>
  </div>
</template>
