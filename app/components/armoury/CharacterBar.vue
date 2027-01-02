<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { knownRest, type GearCharacter } from '~/utils/gearCharacter'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import { reportGearNeeds, type GearStats, type ReadGear } from '~/utils/gearStats'
import { ITEM_REQUIREMENTS } from '~/utils/itemText'
import { RESISTANCES } from '~/utils/resistanceRules'
import { buildResistances, rowOf, type ResistanceReadings } from '~/utils/resistances'

/** What matters most about the character at a glance: resistances and requirements, with the details below and the settings next to it. */
const props = defineProps<{
  character?: GearCharacter
  weaponSet: WeaponSet
  /** Everything that is part of the sums. */
  counted: ReadGear[]
  /** `null` while the list of modifiers is missing. */
  sums: GearStats | null
  /** Without wishes, which nobody sees in the character window of the game. */
  wornSums: GearStats | null
  /** Weapon sets with something in them. */
  sets: Array<{ set: WeaponSet, gear: ReadGear[], sums: GearStats }>
  hasWishes: boolean
  /** A two-handed weapon and something in the other hand are both counted. */
  handsConflict: boolean
  /** The list of modifiers could not be loaded. */
  failed: boolean
  league: string
  /** Of somebody else: nothing can be entered. */
  readonly?: boolean
}>()
const emit = defineEmits<{
  open: [source: ReadGear]
  retry: []
  change: [character: GearCharacter | undefined]
  match: [readings: ResistanceReadings]
  clear: []
}>()
/** Every wish counts instead of the item in its slot, here and in the values of the gear. */
const withWishes = defineModel<boolean>('withWishes', { required: true })

const { t, locale } = useI18n()
const { labelParts, givenText, gapText } = useGearStatTexts()
const { resistanceName, characterText, noteText } = useResistanceTexts()

const report = computed(() => props.sums && buildResistances(props.sums, props.character))
const worn = computed(() => props.wornSums && buildResistances(props.wornSums, props.character))
const needs = computed(() => reportGearNeeds(props.counted, props.weaponSet, props.sets))

/** Nothing is missing for a value an item sets on its own. */
const unknown = computed(() => {
  const known = knownRest(props.character)
  return RESISTANCES.filter(resistance => !known.includes(resistance) && !(worn.value && rowOf(worn.value, resistance).isFixed))
})

const needFacts = computed(() => ITEM_REQUIREMENTS.map(requirement => ({
  key: requirement,
  label: requirement === 'level' ? t('armoury.needs.level') : labelParts(requirement).name,
  value: needs.value.needs.find(need => need.requirement === requirement)?.value.toLocaleString(locale.value) ?? '–',
  note: props.sums ? givenText(requirement, props.sums, props.character) : undefined
})))

/** What is only too low with another weapon set, which a skill can change to at any time. */
const otherSets = computed(() => props.sets.filter(({ set }) => set !== props.weaponSet).flatMap(({ set, sums }) => {
  const short = buildResistances(sums, props.character).rows.filter(({ resistance, missing, isFixed }) => !isFixed && report.value && missing > rowOf(report.value, resistance).missing)
  const values = short.map(({ resistance, missing }) => `${resistanceName(resistance)} ${missing.toLocaleString(locale.value)}`).join(', ')
  return values ? [t('armoury.resistances.otherSet', { set: WEAPON_SET_NAMES[set], values })] : []
}))
const left = computed(() => [
  ...(props.handsConflict ? [t('armoury.sums.gaps.hands')] : []),
  ...(report.value?.notes.map(noteText) ?? []),
  // Attributes are no resistances.
  ...(props.sums?.gaps.filter(gap => gap.kind !== 'sumOnly' || gap.label === 'elementalResistance').map(gapText) ?? [])
])

const isOpen = ref(false)
const detailsId = useId()
/** What nobody would notice while the details are closed. */
const hintCount = computed(() => otherSets.value.length + left.value.length + needs.value.others.length + needs.value.unmet.length + needs.value.unread.length)

const isEditing = ref(false)
/** The settings start at the values of the game. */
const startsWithGame = ref(false)
function takeFromGame() {
  startsWithGame.value = true
  isEditing.value = true
}
watch(isEditing, (now) => {
  if (!now) startsWithGame.value = false
})
const CAPTION = 'font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase'
</script>

<template>
  <LayoutPanel
    v-if="sums && report && worn"
    :title="t('armoury.character.title')"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span>{{ t('armoury.weaponSetNumber', { set: WEAPON_SET_NAMES[weaponSet] }) }}</span>
        <USwitch
          v-if="hasWishes"
          v-model="withWishes"
          size="sm"
          :label="t('armoury.sums.withWishes')"
        />
        <ArmouryCharacterEditor
          v-if="!readonly"
          v-model:open="isEditing"
          :starts-with-game="startsWithGame"
          :character="character"
          :worn="worn.rows"
          :rows="report.rows"
          :weapon-set="weaponSet"
          @change="emit('change', $event)"
          @match="emit('match', $event)"
          @clear="emit('clear')"
        />
      </div>
    </template>

    <div class="grid gap-x-8 gap-y-5 p-4 sm:p-5 lg:grid-cols-2">
      <section class="min-w-0 space-y-2">
        <h3 :class="CAPTION">
          {{ t('armoury.resistances.title') }}
        </h3>
        <ArmouryResistanceTiles :rows="report.rows" />
      </section>
      <section class="min-w-0 space-y-2 lg:border-l lg:border-default lg:pl-8">
        <h3 :class="CAPTION">
          {{ t('armoury.needs.title') }}
        </h3>
        <ArmouryFactTiles :facts="needFacts" />
      </section>
    </div>

    <div
      v-if="unknown.length"
      class="mx-4 mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-l-2 border-primary pl-3 text-sm sm:mx-5"
    >
      <p class="min-w-0">
        <strong class="font-medium text-highlighted">{{ unknown.length === RESISTANCES.length ? t('armoury.resistances.withoutTree') : t('armoury.resistances.withoutTreeFor', { names: unknown.map(resistanceName).join(', ') }) }}</strong>
        {{ t(readonly ? 'armoury.resistances.withoutTreeShared' : 'armoury.resistances.withoutTreeHelp') }}
      </p>
      <UButton
        v-if="!readonly"
        icon="i-lucide-scan-eye"
        @click="takeFromGame"
      >
        {{ t('armoury.character.fromGame') }}
      </UButton>
    </div>

    <div class="border-t border-default">
      <button
        type="button"
        class="flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5 text-left text-sm transition-colors hover:bg-accented/50 focus-visible:outline-2 focus-visible:outline-primary sm:px-5"
        :aria-expanded="isOpen"
        :aria-controls="detailsId"
        @click="isOpen = !isOpen"
      >
        <span class="text-muted">{{ characterText(character) }}</span>
        <span class="flex items-center gap-3 font-medium text-highlighted">
          <span
            v-if="hintCount"
            class="flex items-center gap-1.5 font-normal"
          >
            <UIcon
              name="i-lucide-triangle-alert"
              class="size-4 shrink-0 text-warning"
            />
            {{ t('armoury.character.hints', { count: hintCount }, hintCount) }}
          </span>
          {{ t('armoury.character.details') }}
          <UIcon
            name="i-lucide-chevron-down"
            class="size-4 shrink-0 text-muted transition-transform motion-reduce:transition-none"
            :class="isOpen ? 'rotate-180' : ''"
          />
        </span>
      </button>
      <ArmouryCharacterDetails
        v-if="isOpen"
        :id="detailsId"
        :character="character"
        :counted="counted"
        :sums="sums"
        :report="report"
        :needs="needs"
        :weapon-set="weaponSet"
        :sets="sets"
        :other-sets="otherSets"
        :left="left"
        :is-partial="unknown.length > 0"
        :league="league"
        :readonly="readonly"
        class="border-t border-default"
        @open="emit('open', $event)"
      />
    </div>
  </LayoutPanel>
  <UAlert
    v-else-if="failed"
    color="error"
    variant="subtle"
    icon="i-lucide-circle-alert"
    :title="t('armoury.sums.title')"
    :description="t('itemEditor.statsFailed')"
    :actions="[{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => emit('retry') }]"
  />
  <LayoutPanelLoading
    v-else
    :label="t('armoury.sums.loading')"
    class="min-h-56"
  />
</template>
