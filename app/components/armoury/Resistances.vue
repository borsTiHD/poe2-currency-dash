<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { knownRest, type GearCharacter } from '~/utils/gearCharacter'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import type { GearStats, ReadGear } from '~/utils/gearStats'
import { ELEMENTAL_RESISTANCES, RESISTANCE_RULES, RESISTANCES } from '~/utils/resistanceRules'
import { buildResistances, resistanceOutlook, rowOf, type ResistanceReadings } from '~/utils/resistances'

/** Resistances of the character: the gear, and what the visitor tells about everything else. */
const props = defineProps<{
  character?: GearCharacter
  /** Everything that is part of the sums. */
  counted: ReadGear[]
  sums: GearStats
  /** Without wishes, which nobody sees in the character window of the game. */
  wornSums: GearStats
  weaponSet: WeaponSet
  /** Weapon sets with something in them. */
  sets: Array<{ set: WeaponSet, sums: GearStats }>
  hasWishes: boolean
  /** A two-handed weapon and something in the other hand are both counted. */
  handsConflict: boolean
  league: string
  /** Of somebody else: nothing can be entered. */
  readonly?: boolean
}>()
const emit = defineEmits<{
  change: [character: GearCharacter | undefined]
  match: [readings: ResistanceReadings]
  clear: []
}>()
const withWishes = defineModel<boolean>('withWishes', { required: true })

const { t, locale } = useI18n()
const { gapText, sourceName } = useGearStatTexts()
const { resistanceName, stageText, noteText } = useResistanceTexts()

const report = computed(() => buildResistances(props.sums, props.character))
const worn = computed(() => buildResistances(props.wornSums, props.character))

const unknown = computed(() => {
  const known = knownRest(props.character)
  return RESISTANCES.filter(resistance => !known.includes(resistance))
})
const missesElement = computed(() => ELEMENTAL_RESISTANCES.some((resistance) => {
  const { missing, isFixed } = rowOf(report.value, resistance)
  return missing > 0 && !isFixed
}))
const shortText = (rows: Array<{ resistance: typeof RESISTANCES[number], missing: number }>) => rows.map(({ resistance, missing }) => `${resistanceName(resistance)} ${missing.toLocaleString(locale.value)}`).join(', ')
const outlook = computed(() => resistanceOutlook(props.sums, props.character).map(({ stage, short }) => t(short.length ? 'armoury.resistances.outlookShort' : 'armoury.resistances.outlookDone', { stage: stageText(stage), values: shortText(short) })))

/** What is only too low with another weapon set, which a skill can change to at any time. */
const otherSets = computed(() => props.sets.filter(({ set }) => set !== props.weaponSet).flatMap(({ set, sums }) => {
  const short = buildResistances(sums, props.character).rows.filter(({ resistance, missing, isFixed }) => !isFixed && missing > rowOf(report.value, resistance).missing)
  return short.length ? [t('armoury.resistances.otherSet', { set: WEAPON_SET_NAMES[set], values: shortText(short) })] : []
}))

const free = computed(() => report.value.rows.flatMap(({ resistance, freeOfPenalty }) => freeOfPenalty.slice(0, 1).map(({ source }) => t('armoury.resistances.free', { resistance: resistanceName(resistance), name: sourceName(source) }))))
const left = computed(() => [
  ...(props.handsConflict ? [t('armoury.sums.gaps.hands')] : []),
  ...report.value.notes.map(noteText),
  // Attributes are no resistances.
  ...props.sums.gaps.filter(gap => gap.kind !== 'sumOnly' || gap.label === 'elementalResistance').map(gapText)
])

const isOpen = ref(false)
const isMatching = ref(false)
/** The form is in the settings, which are closed most of the time. */
function startMatching() {
  isOpen.value = true
  isMatching.value = true
}
</script>

<template>
  <LayoutPanel
    :title="t('armoury.resistances.title')"
    :subtitle="t('armoury.resistances.subtitle')"
  >
    <div class="space-y-4 p-4 text-sm sm:p-5">
      <ArmouryCharacterFacts
        v-if="readonly"
        :character="character"
      />
      <ArmouryCharacter
        v-else
        v-model:open="isOpen"
        v-model:matching="isMatching"
        :character="character"
        :worn="worn.rows"
        :weapon-set="weaponSet"
        @change="emit('change', $event)"
        @match="emit('match', $event)"
        @clear="emit('clear')"
      />

      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p>{{ t(withWishes ? 'armoury.sums.countsWishes' : 'armoury.sums.countsWorn', { set: WEAPON_SET_NAMES[weaponSet] }) }}</p>
        <USwitch
          v-if="hasWishes"
          v-model="withWishes"
          size="sm"
          :label="t('armoury.sums.withWishes')"
        />
      </div>

      <ArmouryResistanceTable :rows="report.rows" />

      <div
        v-if="unknown.length"
        class="space-y-2 border-l-2 border-primary pl-3"
      >
        <p>
          <strong class="font-medium text-highlighted">{{ unknown.length === RESISTANCES.length ? t('armoury.resistances.withoutTree') : t('armoury.resistances.withoutTreeFor', { names: unknown.map(resistanceName).join(', ') }) }}</strong>
          {{ t(readonly ? 'armoury.resistances.withoutTreeShared' : 'armoury.resistances.withoutTreeHelp') }}
        </p>
        <UButton
          v-if="!readonly && !isMatching"
          size="xs"
          icon="i-lucide-scan-eye"
          @click="startMatching"
        >
          {{ t('armoury.match.title') }}
        </UButton>
      </div>
      <p
        v-else
        class="text-xs leading-5 text-muted"
      >
        {{ t(readonly ? 'armoury.resistances.withTreeShared' : 'armoury.resistances.withTree') }}
      </p>

      <ArmouryHints :texts="otherSets" />
      <ul
        v-if="free.length"
        class="space-y-1 text-xs leading-5"
      >
        <li
          v-for="text in free"
          :key="text"
        >
          {{ text }}
        </li>
      </ul>
      <ArmouryGapList :texts="left" />

      <section v-if="outlook.length">
        <h3 class="font-medium text-highlighted">
          {{ t('armoury.resistances.outlook') }}
        </h3>
        <ul class="mt-1 space-y-1">
          <li
            v-for="text in outlook"
            :key="text"
          >
            {{ text }}
          </li>
        </ul>
        <p class="mt-1 text-xs leading-5 text-muted">
          {{ t('armoury.resistances.outlookHelp') }}
        </p>
      </section>

      <LayoutDisclosure
        v-if="missesElement"
        :title="t('armoury.topUps.title')"
      >
        <ArmouryTopUps
          :counted="counted"
          :rows="report.rows"
          :character="character"
          :weapon-set="weaponSet"
          :league="league"
          :is-partial="unknown.length > 0"
        />
      </LayoutDisclosure>

      <LayoutDisclosure :title="t('armoury.resistances.rules', { version: RESISTANCE_RULES.version })">
        <ul class="list-disc space-y-1.5 pl-5 text-xs leading-5 marker:text-primary">
          <li
            v-for="rule in ['formula', 'penalty', 'maximum', 'left', 'checked'] as const"
            :key="rule"
          >
            {{ t(`armoury.resistances.ruleTexts.${rule}`) }}
          </li>
        </ul>
      </LayoutDisclosure>
    </div>
  </LayoutPanel>
</template>
