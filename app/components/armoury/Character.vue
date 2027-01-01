<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { bonusResistances, cleanCharacter, countBonuses, hasBonus, knownRest, MAXIMUM_RANGE, REST_RANGE, stageOf, withBonus, type GearCharacter } from '~/utils/gearCharacter'
import type { WeaponSet } from '~/utils/gearSlots'
import {
  RESISTANCE_BONUSES,
  RESISTANCE_STAGES,
  RESISTANCE_TRIALS,
  RESISTANCE_TRIALS_NAME,
  RESISTANCE_TRIALS_STAGE,
  RESISTANCES,
  TRIAL_REWARDS,
  type Resistance,
  type ResistanceBonusId,
  type ResistanceStageId,
  type ResistanceTrialId,
  type TrialReward
} from '~/utils/resistanceRules'
import type { ResistanceReadings, ResistanceRow } from '~/utils/resistances'

/** Progress, permanent bonuses and the passive tree: everything about the resistances that is on no item. */
const props = defineProps<{
  character?: GearCharacter
  /** With the gear that is worn, without wishes: what the game is compared with. */
  worn: ResistanceRow[]
  weaponSet: WeaponSet
}>()
const emit = defineEmits<{
  change: [character: GearCharacter | undefined]
  match: [readings: ResistanceReadings]
  /** Forgets what was entered for the passive tree. */
  clear: []
}>()
const isOpen = defineModel<boolean>('open', { required: true })
/** The form for the values of the game. */
const isMatching = defineModel<boolean>('matching', { required: true })

const { t } = useI18n()
const { labelName } = useGearStatTexts()
const { resistanceName, givesText, stageText } = useResistanceTexts()

const stage = computed(() => stageOf(props.character))
const stageOptions = RESISTANCE_STAGES.map(({ id }) => id)
const known = computed(() => knownRest(props.character))
const hasRest = computed(() => known.value.length > 0 || Object.keys(props.character?.maximum ?? {}).length > 0)
const summary = computed(() => [
  stageText(stage.value),
  t('armoury.character.bonusCount', { count: countBonuses(props.character) }, countBonuses(props.character)),
  t(`armoury.character.restState.${!known.value.length ? 'none' : known.value.length < RESISTANCES.length ? 'some' : 'all'}`)
].join(' · '))

/** The rest was worked out with other bonuses, so it may count one of them twice now. */
const fitting = ref(bonusResistances(props.character))
const isRestInDoubt = computed(() => {
  const now = bonusResistances(props.character)
  return known.value.some(resistance => now[resistance] !== fitting.value[resistance])
})
function confirmRest(character = props.character) {
  fitting.value = bonusResistances(character)
}
const setBonus = (id: ResistanceBonusId, isOn: boolean) => emit('change', withBonus(props.character, id, isOn))
/** Bonuses that come with the progress are new, so the rest does not contain them. */
function setStage(next: ResistanceStageId) {
  const character = cleanCharacter({ ...props.character, stage: next })
  if (!isRestInDoubt.value) confirmRest(character)
  emit('change', character)
}

type TrialChoice = TrialReward | 'none'
const trials = computed(() => RESISTANCE_TRIALS.map(({ id, resistance, attribute, amount }) => ({
  id,
  chosen: props.character?.trials?.[id] ?? 'none' as const,
  label: t('armoury.character.trial', { resistance: resistanceName(resistance) }),
  options: [
    ...TRIAL_REWARDS.map(value => ({ value, label: value === 'resistance' ? givesText({ [resistance]: amount }) : `+${amount} ${labelName(attribute)}` })),
    { value: 'none' as const, label: t('armoury.character.trialOpen') }
  ] satisfies Array<{ value: TrialChoice, label: string }>
})))
function setTrial(id: ResistanceTrialId, value: TrialChoice | undefined) {
  const { [id]: _, ...others } = props.character?.trials ?? {}
  emit('change', cleanCharacter({ ...props.character, trials: value && value !== 'none' ? { ...others, [id]: value } : others }))
}

function setValue(field: 'rest' | 'maximum', resistance: Resistance, value: number | undefined) {
  if (value === props.character?.[field]?.[resistance]) return
  confirmRest()
  emit('change', cleanCharacter({ ...props.character, [field]: { ...props.character?.[field], [resistance]: value } }))
}

const typed = ref<Partial<Record<Resistance, { total?: number, shown?: number }>>>({})
function match(readings: ResistanceReadings) {
  confirmRest()
  typed.value = {}
  isMatching.value = false
  emit('match', readings)
}
function clear() {
  confirmRest()
  emit('clear')
}

const matchButton = useTemplateRef('matchButton')
// The form goes away with the field that had the focus.
watch(isMatching, (now) => {
  if (!now && isOpen.value) matchButton.value?.$el.focus({ preventScroll: true })
}, { flush: 'post' })
watch(isOpen, (now) => {
  if (!now) isMatching.value = false
})
const CAPTION = 'font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase'
</script>

<template>
  <LayoutDisclosure
    v-model:open="isOpen"
    :title="t('armoury.character.title')"
    :summary="summary"
  >
    <div class="space-y-6 border-l border-accented pl-3 text-sm sm:pl-4">
      <section class="space-y-2">
        <h4 :class="CAPTION">
          {{ t('armoury.character.progress') }}
        </h4>
        <USelect
          :model-value="stage"
          :items="stageOptions.map(value => ({ value, label: stageText(value) }))"
          value-key="value"
          label-key="label"
          :aria-label="t('armoury.character.progress')"
          class="w-full max-w-xs"
          @update:model-value="setStage($event as ResistanceStageId)"
        />
        <p class="text-xs leading-5 text-muted">
          {{ t('armoury.character.progressHelp') }}
        </p>
      </section>

      <section class="space-y-3">
        <h4 :class="CAPTION">
          {{ t('armoury.character.bonuses') }}
        </h4>
        <p class="text-xs leading-5 text-muted">
          {{ t('armoury.character.bonusesHelp') }}
        </p>
        <ul class="space-y-2.5">
          <li
            v-for="bonus in RESISTANCE_BONUSES"
            :key="bonus.id"
          >
            <USwitch
              :model-value="hasBonus(character, bonus.id)"
              size="sm"
              :label="givesText(bonus.gives)"
              :description="`${t(`armoury.character.stages.${bonus.stage}`)} · ${bonus.name}`"
              :ui="{ description: 'text-xs' }"
              @update:model-value="setBonus(bonus.id, $event)"
            />
          </li>
        </ul>
        <p class="text-xs text-muted">
          {{ t('armoury.character.trialsHelp', { stage: t(`armoury.character.stages.${RESISTANCE_TRIALS_STAGE}`), name: RESISTANCE_TRIALS_NAME }) }}
        </p>
        <ArmouryChoice
          v-for="trial in trials"
          :key="trial.id"
          :model-value="trial.chosen"
          :label="trial.label"
          :options="trial.options"
          size="xs"
          @update:model-value="setTrial(trial.id, $event)"
        />
        <div
          v-if="isRestInDoubt"
          role="status"
          class="space-y-2 border-l-2 border-warning pl-3 text-xs leading-5"
        >
          <p>{{ t('armoury.character.restInDoubt') }}</p>
          <div class="flex flex-wrap gap-2">
            <UButton
              size="xs"
              @click="isMatching = true"
            >
              {{ t('armoury.character.matchAgain') }}
            </UButton>
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              @click="confirmRest()"
            >
              {{ t('armoury.character.restFits') }}
            </UButton>
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <h4 :class="CAPTION">
          {{ t('armoury.character.rest') }}
        </h4>
        <p class="text-xs leading-5 text-muted">
          {{ t('armoury.character.restHelp') }}
        </p>
        <ArmouryGameMatch
          v-if="isMatching"
          v-model="typed"
          :rows="worn"
          :stage="stageText(stage)"
          :weapon-set="weaponSet"
          @match="match"
          @cancel="isMatching = false"
        />
        <UButton
          v-else
          ref="matchButton"
          color="primary"
          :variant="known.length ? 'outline' : 'solid'"
          size="sm"
          icon="i-lucide-scan-eye"
          @click="isMatching = true"
        >
          {{ t('armoury.match.title') }}
        </UButton>
        <div class="grid max-w-sm grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-x-2 gap-y-1.5">
          <span />
          <span
            class="text-xs text-muted"
            aria-hidden="true"
          >{{ t('armoury.resistances.columns.rest') }}</span>
          <span
            class="text-xs text-muted"
            aria-hidden="true"
          >{{ t('armoury.character.moreMaximum') }}</span>
          <template
            v-for="resistance in RESISTANCES"
            :key="resistance"
          >
            <span>{{ resistanceName(resistance) }}</span>
            <ArmouryPercentField
              :model-value="character?.rest?.[resistance]"
              :label="t('armoury.character.restFor', { name: resistanceName(resistance) })"
              v-bind="REST_RANGE"
              placeholder="–"
              @update:model-value="setValue('rest', resistance, $event)"
            />
            <ArmouryPercentField
              :model-value="character?.maximum?.[resistance]"
              :label="t('armoury.character.maximumFor', { name: resistanceName(resistance) })"
              v-bind="MAXIMUM_RANGE"
              placeholder="0"
              @update:model-value="setValue('maximum', resistance, $event)"
            />
          </template>
        </div>
        <UButton
          v-if="hasRest"
          color="neutral"
          variant="link"
          size="xs"
          icon="i-lucide-eraser"
          class="px-0"
          @click="clear"
        >
          {{ t('armoury.character.clearRest') }}
        </UButton>
      </section>
    </div>
  </LayoutDisclosure>
</template>
