<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useArmouryPage'
import { gearSourceOf, type NewGear } from '~/utils/gearPaste'
import { JEWELS, type GearPlace, type GearSlotId } from '~/utils/gearSlots'
import { cleanCost, type GearCost } from '~/utils/gearStore'
import { scrollToElement } from '~/utils/scroll'
import type { TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** Something new next to what is in its place, or the question where it belongs. */
const props = defineProps<{
  gear: NewGear
  /** It becomes the wish of the slot and is not worn. */
  wish: boolean
  /** Place to compare with, missing while nobody knows it; all places it fits into are in `options`. */
  place?: GearSlotId
  options: GearPlace[]
  /** Missing when the chosen place is free. */
  worn?: WornItem
  /** Places with something of the same kind: an item and a wish do not replace each other. */
  taken: GearSlotId[]
  /** What the link of a wish asked for and is missing here. */
  leftOut?: TradeLinkLeftOut | null
  /** How many others wait behind it. */
  waiting?: number
}>()
const emit = defineEmits<{ 'update:place': [place: GearPlace], 'wear': [cost?: GearCost], 'wish': [], 'cancel': [] }>()

const { t } = useI18n()
const { placeName, costText } = useGearTexts()

const source = computed(() => gearSourceOf(props.gear))
const title = computed(() => t(props.place ? 'armoury.compare.title' : 'armoury.ask.title'))
const subtitle = computed(() => {
  if (!props.place) return t(props.gear.kind === 'wish' && !props.gear.state.category ? 'armoury.ask.help' : 'armoury.ask.several')
  const key = props.worn ? 'taken' : 'free'
  return t(`armoury.compare.${props.wish ? `${key}Wish` : key}`, { place: placeName(props.place) })
})
function optionLabel(option: GearPlace): string {
  const isTaken = option !== JEWELS && props.taken.includes(option)
  // "Free" would sound as if nothing was worn there.
  if (props.wish) return isTaken ? t('armoury.compare.wishOption', { place: placeName(option) }) : placeName(option)
  const isFree = option !== JEWELS && !isTaken
  return isFree ? t('armoury.compare.freeOption', { place: placeName(option) }) : placeName(option)
}

const offered = computed(() => props.gear.kind === 'item' ? cleanCost(props.gear.item.price) : undefined)
/** Off until the visitor wants it: on own items the price is the own asking price. */
const takesPrice = ref(false)
const showsLeftOut = ref(true)
const panel = useTemplateRef<HTMLElement>('panel')

/** The decision is below the slots on small screens. */
async function show() {
  takesPrice.value = false
  showsLeftOut.value = true
  await nextTick()
  panel.value?.focus({ preventScroll: true })
  scrollToElement(panel.value)
}
onMounted(show)
watch([() => props.gear, () => props.wish], show)
</script>

<template>
  <div
    ref="panel"
    tabindex="-1"
    role="region"
    :aria-label="title"
    class="scroll-mt-28 focus-visible:outline-none"
  >
    <LayoutPanel
      accent
      :title="title"
      :subtitle="subtitle"
    >
      <ItemEditorLeftOut
        v-if="leftOut && showsLeftOut"
        :parts="leftOut"
        class="rounded-none"
        @close="showsLeftOut = false"
      />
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
            {{ optionLabel(option) }}
          </UButton>
        </div>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div class="flex flex-wrap gap-2">
            <UButton
              v-if="place"
              icon="i-lucide-check"
              @click="emit('wear', takesPrice ? offered : undefined)"
            >
              {{ t(worn ? 'armoury.compare.replace' : wish ? 'armoury.compare.enter' : 'armoury.compare.wear') }}
            </UButton>
            <UButton
              v-if="place && worn && !wish"
              color="neutral"
              variant="outline"
              icon="i-lucide-bookmark-plus"
              @click="emit('wish')"
            >
              {{ t('armoury.compare.asWish') }}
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
          <p
            v-if="waiting"
            role="status"
            class="text-sm text-muted"
          >
            {{ t('armoury.ask.waiting', { count: waiting }, waiting) }}
          </p>
        </div>

        <div class="grid gap-4 @lg:grid-cols-2">
          <section
            v-if="worn"
            class="min-w-0 space-y-2"
          >
            <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
              {{ t(worn.isWish ? 'armoury.compare.wished' : 'armoury.compare.worn') }}
            </h3>
            <ArmouryGearCard
              :source="worn.entry.source"
              :wish="worn.isWish"
            />
            <p
              v-if="worn.entry.cost"
              class="text-xs text-muted"
            >
              {{ t('armoury.cost.label') }}: {{ costText(worn.entry.cost) }}
            </p>
          </section>
          <section class="min-w-0 space-y-2">
            <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
              {{ t(wish ? 'armoury.compare.newWish' : 'armoury.compare.new') }}
            </h3>
            <ArmouryGearCard
              :source="source"
              :wish="wish"
            />
          </section>
        </div>
      </div>
    </LayoutPanel>
  </div>
</template>
