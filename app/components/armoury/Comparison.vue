<script setup lang="ts">
import type { ItemVersion, TakeOver } from '~/composables/useArmouryPage'
import { useGearSearch } from '~/composables/useGearSearch'
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useGearView'
import type { NewGear } from '~/utils/gearPaste'
import { JEWELS, type GearPlace, type GearSlotId } from '~/utils/gearSlots'
import { cleanCost, MAX_GEAR_JEWELS, type GearCost, type GearEntry, type GearSet } from '~/utils/gearStore'
import { scrollToElement } from '~/utils/scroll'
import type { TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** Something new next to what is in its place, or the question where it belongs. */
const props = defineProps<{
  gear: NewGear
  /** Note and cost it can have from another entry. */
  takeOver?: TakeOver
  /** The entry it becomes, or already is. */
  entry: GearEntry
  /** It becomes the wish of the slot and is not worn. */
  wish: boolean
  /** Place to compare with, missing while nobody knows it; all places it fits into are in `options`. */
  place?: GearPlace
  options: GearPlace[]
  /** Missing when the chosen place is free. */
  worn?: WornItem
  /** Jewels have no places, so the visitor chooses the one to compare with. */
  jewels: WornItem[]
  /** Item of the other hand that does not fit next to it. */
  otherHand?: WornItem
  /** The other hand stays all the same. */
  keepsHands?: boolean
  /** The item was edited here and then copied again: which of both it is now. */
  version?: ItemVersion
  /** Where it is already, missing for a new one. */
  origin?: 'bench' | 'wish'
  /** Wish of the slot, which the new item may fulfil. */
  wished?: WornItem
  /** The set as it is, and as it will be when the item is put on. */
  before: GearSet
  after?: GearSet | null
  /** Places with something of the same kind: an item and a wish do not replace each other. */
  taken: GearSlotId[]
  /** What the link of a wish asked for and is missing here. */
  leftOut?: TradeLinkLeftOut | null
  /** How many others wait behind it. */
  waiting?: number
  league: string
  /** Currency to show costs in. */
  targetId: string
}>()
const emit = defineEmits<{
  'update:place': [place: GearPlace]
  'update:jewel': [jewel?: string]
  'update:keepsHands': [keepsHands: boolean]
  'update:version': [version: ItemVersion]
  'update:takeOver': [takesOver: boolean]
  'wear': [cost?: GearCost]
  'bench': [cost?: GearCost]
  'wish': []
  'cancel': []
  /** Level and attributes of the character, which say whether it is enough. */
  'enterValues': []
}>()

const { t } = useI18n()
const { placeName, costText } = useGearTexts()

const title = computed(() => t(props.place ? 'armoury.compare.title' : 'armoury.ask.title'))
const subtitle = computed(() => {
  if (!props.place) return t(props.gear.kind === 'wish' && !props.gear.state.category ? 'armoury.ask.help' : 'armoury.ask.several')
  if (props.place === JEWELS) return t('armoury.compare.jewel')
  const key = props.worn ? 'taken' : 'free'
  return t(`armoury.compare.${props.wish ? `${key}Wish` : props.worn && props.origin === 'bench' ? 'benched' : key}`, { place: placeName(props.place) })
})
function optionLabel(option: GearPlace): string {
  const isTaken = option !== JEWELS && props.taken.includes(option)
  // "Free" would sound as if nothing was worn there.
  if (props.wish) return isTaken ? t('armoury.compare.wishOption', { place: placeName(option) }) : placeName(option)
  const isFree = option !== JEWELS && !isTaken
  return isFree ? t('armoury.compare.freeOption', { place: placeName(option) }) : placeName(option)
}

const places = computed(() => props.options.map(value => ({ value, label: optionLabel(value) })))
const VERSIONS: ItemVersion[] = ['edited', 'copied']
const versions = computed(() => VERSIONS.map(value => ({ value, label: t(`armoury.edit.versions.${value}`) })))
const ONE_MORE = 'more'
const jewelOptions = computed(() => [
  ...(props.before.jewels.length < MAX_GEAR_JEWELS ? [{ value: ONE_MORE, label: t('armoury.compare.oneMoreJewel') }] : []),
  ...props.jewels.map(({ entry, name }) => ({ value: entry.id, label: name }))
])

/** What goes when it is put on. */
const leaving = computed(() => [props.worn, props.keepsHands ? undefined : props.otherHand].filter(item => item !== undefined))
const shownOld = computed(() => props.worn?.isWish ? [props.worn] : leaving.value)
const offered = computed(() => {
  const price = props.gear.kind === 'item' ? cleanCost(props.gear.item.price) : undefined
  const { cost } = props.entry
  return price && cost?.amount === price.amount && cost.currency === price.currency ? undefined : price
})
/** A wrong cost is easily removed, a forgotten price is gone. Only a cost that is already noted is never replaced unasked. */
const takesPrice = ref(!props.entry.cost)
watch(() => !props.entry.cost, (isMissing) => {
  takesPrice.value = isMissing
})
const takeOverTexts = computed(() => {
  if (!props.takeOver) return undefined
  const { same, name, from: { note, cost } } = props.takeOver
  const what = note && cost ? 'both' : note ? 'note' : cost ? 'cost' : undefined
  return same
    ? { label: t('armoury.takeOver.same', { name }), help: t(`armoury.takeOver.${what ? 'sameKeeps' : 'sameHelp'}`) }
    : { label: t(`armoury.takeOver.${what ?? 'both'}`, { name }), help: [cost ? costText(cost) : '', note].filter(Boolean).join(' · ') }
})
const showsLeftOut = ref(true)
const panel = useTemplateRef<HTMLElement>('panel')

/** The decision is below the slots on small screens. */
async function show() {
  takesPrice.value = !props.entry.cost
  showsLeftOut.value = true
  await nextTick()
  panel.value?.focus({ preventScroll: true })
  scrollToElement(panel.value)
}
onMounted(show)

const differences = useTemplateRef<HTMLElement>('differences')
function showDifferences() {
  differences.value?.focus({ preventScroll: true })
  scrollToElement(differences.value, 'start')
}
watch([() => props.entry.id, () => props.wish], show)

const { search: wishSearch } = useGearSearch(() => props.wished?.entry.source)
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
        <ArmouryChoice
          v-if="options.length > 1"
          :model-value="place"
          :label="t('armoury.compare.place')"
          :options="places"
          @update:model-value="$event && emit('update:place', $event)"
        />
        <div
          v-if="version"
          class="space-y-2"
        >
          <p class="text-sm">
            {{ t('armoury.edit.twoVersions') }}
          </p>
          <ArmouryChoice
            :model-value="version"
            :label="t('armoury.edit.versionLabel')"
            :options="versions"
            @update:model-value="$event && emit('update:version', $event)"
          />
        </div>
        <FilterField
          v-if="place === JEWELS && !wish && jewels.length"
          :label="t('armoury.compare.jewelLabel')"
          class="max-w-sm"
        >
          <USelect
            :model-value="worn?.entry.id ?? ONE_MORE"
            :items="jewelOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            @update:model-value="emit('update:jewel', $event === ONE_MORE ? undefined : $event)"
          />
        </FilterField>
        <div
          v-if="otherHand"
          class="space-y-2"
        >
          <ArmouryHints :texts="[t(keepsHands ? 'armoury.compare.handsKept' : 'armoury.compare.hands', { name: otherHand.name })]" />
          <UCheckbox
            :model-value="keepsHands ?? false"
            :label="t('armoury.compare.keepHands', { name: otherHand.name })"
            :description="t('armoury.compare.keepHandsHelp')"
            @update:model-value="emit('update:keepsHands', $event === true)"
          />
        </div>

        <UCheckbox
          v-if="takeOver && takeOverTexts"
          :model-value="takeOver.isOn"
          :label="takeOverTexts.label"
          :description="takeOverTexts.help"
          :ui="{ description: 'line-clamp-3 break-words' }"
          @update:model-value="emit('update:takeOver', $event === true)"
        />

        <!-- The cards are long when they are below each other. -->
        <UButton
          v-if="place && after && (!wish || worn)"
          color="neutral"
          variant="link"
          size="sm"
          icon="i-lucide-arrow-down"
          class="px-0 @lg:hidden"
          @click="showDifferences"
        >
          {{ t('armoury.compare.toDifferences') }}
        </UButton>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div class="flex flex-wrap gap-2">
            <UButton
              v-if="place"
              icon="i-lucide-check"
              @click="emit('wear', takesPrice ? offered : undefined)"
            >
              {{ t(!wish ? 'armoury.compare.wear' : worn ? 'armoury.compare.replace' : 'armoury.compare.enter') }}
            </UButton>
            <UButton
              v-if="place && !wish && origin !== 'bench'"
              color="neutral"
              variant="outline"
              icon="i-lucide-archive"
              @click="emit('bench', takesPrice ? offered : undefined)"
            >
              {{ t('armoury.bench.put') }}
            </UButton>
            <UButton
              v-if="place && !wish && origin !== 'wish'"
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
              {{ t(wish ? 'common.cancel' : origin ? `armoury.${origin}.leave` : 'armoury.compare.discard') }}
            </UButton>
          </div>
          <UCheckbox
            v-if="offered && !wish"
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
            v-for="item in shownOld"
            :key="item.entry.id"
            class="min-w-0 space-y-2"
          >
            <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
              {{ item.isWish ? t('armoury.compare.wished') : shownOld.length > 1 ? t('armoury.compare.wornAt', { place: placeName(item.place) }) : t('armoury.compare.worn') }}
            </h3>
            <ArmouryGearCard
              :source="item.entry.source"
              :wish="item.isWish"
            />
          </section>
          <section class="min-w-0 space-y-2">
            <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
              {{ t(wish ? 'armoury.compare.newWish' : 'armoury.compare.new') }}
            </h3>
            <ArmouryGearCard
              :source="entry.source"
              :wish="wish"
            />
          </section>
        </div>

        <div
          ref="differences"
          tabindex="-1"
          class="scroll-mt-28 space-y-4 focus-visible:outline-none empty:hidden"
        >
          <ArmouryCostComparison
            v-if="place && !wish"
            :before="leaving.map(({ name, entry: old }) => ({ name, cost: old.cost }))"
            :after="entry.cost ?? offered"
            :is-price="!entry.cost"
            :league="league"
            :target-id="targetId"
          />
          <ArmouryDifferences
            v-if="place && after && (!wish || worn)"
            :before="before"
            :after="after"
            :place="place"
            :role="wish ? 'wish' : 'worn'"
            @enter-values="emit('enterValues')"
          />
        </div>
      </div>
      <ArmouryWishCheck
        v-if="wished && wishSearch && entry.source.kind === 'item'"
        :text="entry.source.text"
        :search="wishSearch"
        :exact="wished.entry.source.kind === 'item'"
        offer
        class="border-t border-b-0"
      />
    </LayoutPanel>
  </div>
</template>
