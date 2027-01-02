<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { LOWEST_START_ATTRIBUTE, matchGame, type GameReadings, type TypedReadings } from '~/utils/gearAttributes'
import { ATTRIBUTE_RANGE, LEVEL_RANGE, type GearCharacter } from '~/utils/gearCharacter'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import type { ReadGear } from '~/utils/gearStats'
import { ITEM_REQUIREMENTS, type ItemRequirement } from '~/utils/itemText'
import { HIGHEST_MAXIMUM_RESISTANCE, type Resistance } from '~/utils/resistanceRules'
import { isPossibleReading, type ResistanceReading, type ResistanceRow } from '~/utils/resistances'
import { scrollToElement } from '~/utils/scroll'

/** Values of the character window, from which the page works out what it does not know. */
const props = defineProps<{
  /** With the gear that is worn, without wishes. */
  rows: ResistanceRow[]
  /** The same gear, item by item. */
  worn: ReadGear[]
  character?: GearCharacter
  stage: string
  weaponSet: WeaponSet
  /** The cursor starts in the first field. */
  autofocus?: boolean
}>()
const emit = defineEmits<{ match: [readings: GameReadings] }>()
/** What was typed in so far. */
const typed = defineModel<TypedReadings>({ required: true })

const { t } = useI18n()
const { resistanceName } = useResistanceTexts()
const { labelParts, sourceName } = useGearStatTexts()

const form = useTemplateRef('form')
function focus() {
  form.value?.querySelector('input')?.focus({ preventScroll: true })
  scrollToElement(form.value)
}
onMounted(() => props.autofocus && focus())
defineExpose({ focus })

/** Nothing can be worked out from a value an item sets on its own. */
const rows = computed(() => props.rows.map(({ resistance, isFixed }) => ({ resistance, isFixed, ...typed.value.resistances?.[resistance] })))
const isComplete = (entry: Partial<ResistanceReading>): entry is ResistanceReading => entry.total !== undefined
const isWrong = ({ total, shown }: Partial<ResistanceReading>) => total !== undefined && !isPossibleReading({ total, shown })
const missesTotal = ({ total, shown }: Partial<ResistanceReading>) => total === undefined && shown !== undefined
const problem = computed(() => rows.value.some(isWrong) ? t('armoury.match.wrong', { max: HIGHEST_MAXIMUM_RESISTANCE }) : rows.value.some(missesTotal) ? t('armoury.match.missesTotal') : '')
const canMatch = computed(() => !problem.value && (ownValues.value.some(({ value }) => value !== undefined) || rows.value.some(row => !row.isFixed && isComplete(row))))

function type(resistance: Resistance, side: keyof ResistanceReading, value: number | undefined) {
  const { resistances } = typed.value
  typed.value = { ...typed.value, resistances: { ...resistances, [resistance]: { ...resistances?.[resistance], [side]: value } } }
}

const ownValues = computed(() => ITEM_REQUIREMENTS.map(requirement => ({
  requirement,
  name: requirement === 'level' ? t('armoury.needs.level') : labelParts(requirement).name,
  value: requirement === 'level' ? typed.value.level : typed.value.attributes?.[requirement],
  range: requirement === 'level' ? LEVEL_RANGE : { min: 0, max: ATTRIBUTE_RANGE.max }
})))
function typeOwn(requirement: ItemRequirement, value: number | undefined) {
  typed.value = requirement === 'level' ? { ...typed.value, level: value } : { ...typed.value, attributes: { ...typed.value.attributes, [requirement]: value } }
}

const readings = computed((): GameReadings => ({
  level: typed.value.level,
  attributes: typed.value.attributes,
  resistances: Object.fromEntries(rows.value.flatMap(row => !row.isFixed && isComplete(row) ? [[row.resistance, { total: row.total, shown: row.shown }]] : []))
}))
/** What comes out of it, to name what does not fit before it is stored. */
const preview = computed(() => matchGame(props.worn, props.character, readings.value))
const namesOf = (sources: ReadGear[]) => sources.map(sourceName).join(', ')
const findings = computed(() => {
  const { unusable, carried, low } = preview.value
  return [
    ...(unusable.length ? [t('armoury.match.unusable', { names: namesOf(unusable) })] : []),
    ...(carried.length ? [t('armoury.match.carried', { names: namesOf(carried) })] : []),
    ...(low.length ? [t('armoury.match.low', { values: low.map(({ attribute, rest }) => `${labelParts(attribute).name} ${rest}`).join(', '), min: LOWEST_START_ATTRIBUTE })] : [])
  ]
})

function match() {
  if (!canMatch.value) return
  emit('match', readings.value)
}
</script>

<template>
  <form
    ref="form"
    class="space-y-3"
    :aria-label="t('armoury.match.title')"
    @submit.prevent="match"
  >
    <ol class="list-decimal space-y-1 pl-5 text-xs leading-5 marker:text-primary">
      <li>{{ t('armoury.match.check', { stage, set: WEAPON_SET_NAMES[weaponSet] }) }}</li>
      <li>{{ t('armoury.match.open') }}</li>
      <li>{{ t('armoury.match.type') }}</li>
      <li>{{ t('armoury.match.red') }}</li>
    </ol>
    <div class="grid max-w-sm grid-cols-4 items-end gap-2 text-sm">
      <div
        v-for="own in ownValues"
        :key="own.requirement"
        class="min-w-0 space-y-1"
      >
        <span
          class="block truncate text-xs"
          aria-hidden="true"
        >{{ own.name }}</span>
        <ArmouryWholeNumberField
          :model-value="own.value"
          :label="t('armoury.match.ownFor', { name: own.name })"
          v-bind="own.range"
          @update:model-value="typeOwn(own.requirement, $event)"
        />
      </div>
    </div>
    <div class="grid max-w-sm grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-x-2 gap-y-1.5 text-sm">
      <span />
      <span
        class="text-xs text-muted"
        aria-hidden="true"
      >{{ t('armoury.match.shown') }}</span>
      <span
        class="text-xs text-muted"
        aria-hidden="true"
      >{{ t('armoury.match.total') }}</span>
      <template
        v-for="row in rows"
        :key="row.resistance"
      >
        <span>{{ resistanceName(row.resistance) }}</span>
        <span
          v-if="row.isFixed"
          class="col-span-2 text-xs text-muted"
        >{{ t('armoury.match.fixed') }}</span>
        <template v-else>
          <ArmouryWholeNumberField
            :model-value="row.shown"
            :label="t('armoury.match.shownFor', { name: resistanceName(row.resistance) })"
            :invalid="isWrong(row)"
            placeholder="75"
            @update:model-value="type(row.resistance, 'shown', $event)"
          />
          <ArmouryWholeNumberField
            :model-value="row.total"
            :label="t('armoury.match.totalFor', { name: resistanceName(row.resistance) })"
            :invalid="isWrong(row) || missesTotal(row)"
            placeholder="(94)"
            @update:model-value="type(row.resistance, 'total', $event)"
          />
        </template>
      </template>
    </div>
    <p
      role="status"
      class="text-xs"
      :class="problem ? 'text-error' : 'text-muted'"
    >
      {{ problem || t('armoury.match.keeps') }}
    </p>
    <ArmouryHints :texts="findings" />
    <UButton
      type="submit"
      icon="i-lucide-check"
      :disabled="!canMatch"
    >
      {{ t(preview.low.length ? 'armoury.match.applyAnyway' : 'armoury.match.apply') }}
    </UButton>
  </form>
</template>
