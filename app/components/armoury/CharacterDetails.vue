<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import type { AttributeNote, RequirementReport } from '~/utils/gearAttributes'
import type { GearCharacter } from '~/utils/gearCharacter'
import type { WeaponSet } from '~/utils/gearSlots'
import type { GearNeedReport, GearStats, ReadGear } from '~/utils/gearStats'
import { ELEMENTAL_RESISTANCES, RESISTANCE_RULES } from '~/utils/resistanceRules'
import { resistanceOutlook, rowOf, type ResistanceReport } from '~/utils/resistances'

/** How the numbers of the character come about, what they leave out, and what can be done about them. */
const props = defineProps<{
  character?: GearCharacter
  counted: ReadGear[]
  sums: GearStats
  report: ResistanceReport
  needs: GearNeedReport
  requirements: RequirementReport
  /** The same for every weapon set in use. */
  setRequirements: Array<{ set: WeaponSet, report: RequirementReport }>
  /** Lines that leave the attributes open. */
  attributeNotes: AttributeNote[]
  weaponSet: WeaponSet
  /** What is lower with other weapon sets. */
  otherSets: string[]
  /** What the resistances leave out. */
  left: string[]
  /** The passive tree is not known for every resistance. */
  isPartial: boolean
  league: string
  /** Of somebody else. */
  readonly?: boolean
}>()
defineEmits<{ open: [source: ReadGear] }>()

const { t, locale } = useI18n()
const { sourceName } = useGearStatTexts()
const { resistanceName, stageText } = useResistanceTexts()

const missesElement = computed(() => ELEMENTAL_RESISTANCES.some((resistance) => {
  const { missing, isFixed } = rowOf(props.report, resistance)
  return missing > 0 && !isFixed
}))
const outlook = computed(() => resistanceOutlook(props.sums, props.character).map(({ stage, short }) => t(short.length ? 'armoury.resistances.outlookShort' : 'armoury.resistances.outlookDone', {
  stage: stageText(stage),
  values: short.map(({ resistance, missing }) => `${resistanceName(resistance)} ${missing.toLocaleString(locale.value)}`).join(', ')
})))
const free = computed(() => props.report.rows.flatMap(({ resistance, freeOfPenalty }) => freeOfPenalty.slice(0, 1).map(({ source }) => t('armoury.resistances.free', { resistance: resistanceName(resistance), name: sourceName(source) }))))
const HEADLINE = 'font-medium text-highlighted'
</script>

<template>
  <div class="grid gap-x-8 gap-y-6 p-4 text-sm sm:p-5 lg:grid-cols-2 lg:items-start">
    <div class="min-w-0 space-y-4">
      <section class="space-y-3">
        <div>
          <h3 :class="HEADLINE">
            {{ t('armoury.resistances.title') }}
          </h3>
          <p class="text-xs leading-5 text-muted">
            {{ t('armoury.resistances.subtitle') }}
          </p>
        </div>
        <ArmouryResistanceTable :rows="report.rows" />
        <p
          v-if="!isPartial"
          class="text-xs leading-5 text-muted"
        >
          {{ t(readonly ? 'armoury.resistances.withTreeShared' : 'armoury.resistances.withTree') }}
        </p>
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
      </section>
      <ArmouryHints :texts="otherSets" />
      <ArmouryGapList :texts="left" />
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

    <div class="min-w-0 space-y-6">
      <ArmouryNeeds
        :counted="counted"
        :report="needs"
        :requirements="requirements"
        :sets="setRequirements"
        :notes="attributeNotes"
        @open="$emit('open', $event)"
      />
      <section v-if="outlook.length">
        <h3 :class="HEADLINE">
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
      <div
        v-if="readonly || missesElement"
        class="space-y-2"
      >
        <ArmouryCharacterFacts
          v-if="readonly"
          :character="character"
        />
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
            :is-partial="isPartial"
          />
        </LayoutDisclosure>
      </div>
    </div>
  </div>
</template>
