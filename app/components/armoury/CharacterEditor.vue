<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import type { GameReadings, TypedReadings } from '~/utils/gearAttributes'
import { ATTRIBUTE_RANGE, bonusAttribute, bonusResistances, cleanCharacter, hasBonus, knownAttributes, knownRest, LEVEL_RANGE, MAXIMUM_RANGE, REST_RANGE, stageOf, withBonus, type GearCharacter } from '~/utils/gearCharacter'
import type { WeaponSet } from '~/utils/gearSlots'
import type { ReadGear } from '~/utils/gearStats'
import { ITEM_ATTRIBUTES, type ItemAttribute } from '~/utils/itemText'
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
import type { ResistanceRow } from '~/utils/resistances'

/** Button and side panel for progress, permanent bonuses and the passive tree: everything about the character that is on no item. */
const props = defineProps<{
  character?: GearCharacter
  /** With the gear that is worn, without wishes: what the game is compared with. */
  worn: ResistanceRow[]
  wornGear: ReadGear[]
  /** As the page shows them, to see what a change does. */
  rows: ResistanceRow[]
  weaponSet: WeaponSet
  /** Opens at the values of the game instead of at the top. */
  startsWithGame?: boolean
}>()
const emit = defineEmits<{
  change: [character: GearCharacter | undefined]
  match: [readings: GameReadings]
  /** Forgets everything that was entered from the game. */
  clear: []
}>()
const isOpen = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const { labelName, labelParts } = useGearStatTexts()
const { resistanceName, givesText, stageText, bonusText, restText } = useResistanceTexts()

const stage = computed(() => stageOf(props.character))
const stageOptions = RESISTANCE_STAGES.map(({ id }) => id)
const known = computed(() => [...knownRest(props.character), ...knownAttributes(props.character)])
/** Resistances and attributes from bonuses and tattoos. */
const givenBy = (character?: GearCharacter) => ({
  ...bonusResistances(character),
  ...Object.fromEntries(ITEM_ATTRIBUTES.map(attribute => [attribute, bonusAttribute(character, attribute)])) as Record<ItemAttribute, number>
})
const hasRest = computed(() => known.value.length > 0 || props.character?.level !== undefined || Object.keys(props.character?.maximum ?? {}).length > 0)
/** The rest was worked out with other bonuses, so it may count one of them twice now. */
const fitting = ref(givenBy(props.character))
const isRestInDoubt = computed(() => {
  const now = givenBy(props.character)
  return known.value.some(name => now[name] !== fitting.value[name])
})
function confirmRest(character = props.character) {
  fitting.value = givenBy(character)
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

function setLevel(level: number | undefined) {
  if (level !== props.character?.level) emit('change', cleanCharacter({ ...props.character, level }))
}
function setAttribute(attribute: ItemAttribute, value: number | undefined) {
  if (value === props.character?.attributes?.[attribute]) return
  confirmRest()
  emit('change', cleanCharacter({ ...props.character, attributes: { ...props.character?.attributes, [attribute]: value } }))
}

const typed = ref<TypedReadings>({})
function match(readings: GameReadings) {
  confirmRest()
  typed.value = {}
  emit('match', readings)
  isOpen.value = false
}
function clear() {
  confirmRest()
  emit('clear')
}

const gameForm = useTemplateRef('gameForm')
</script>

<template>
  <USlideover
    v-model:open="isOpen"
    :title="t('armoury.character.edit')"
    :description="t('armoury.character.editHelp')"
    :ui="{ content: 'max-w-none sm:max-w-xl', header: 'shrink-0 py-3', footer: 'block p-4 sm:px-6' }"
  >
    <UButton
      color="neutral"
      variant="outline"
      icon="i-lucide-user-round-cog"
    >
      {{ t('armoury.character.edit') }}
    </UButton>

    <template #body>
      <div class="space-y-8 text-sm">
        <section class="space-y-2">
          <LayoutPanelTitle>{{ t('armoury.character.progress') }}</LayoutPanelTitle>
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
          <LayoutPanelTitle>{{ t('armoury.match.title') }}</LayoutPanelTitle>
          <ArmouryGameMatch
            ref="gameForm"
            v-model="typed"
            :rows="worn"
            :worn="wornGear"
            :character="character"
            :stage="stageText(stage)"
            :weapon-set="weaponSet"
            :autofocus="startsWithGame"
            @match="match"
          />
        </section>

        <div class="space-y-2">
          <LayoutDisclosure
            :title="t('armoury.character.bonuses')"
            :summary="bonusText(character)"
          >
            <div class="space-y-3 border-l border-accented pl-3 sm:pl-4">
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
            </div>
          </LayoutDisclosure>
          <div
            v-if="isRestInDoubt"
            role="status"
            class="space-y-2 border-l-2 border-warning pl-3 text-xs leading-5"
          >
            <p>{{ t('armoury.character.restInDoubt') }}</p>
            <div class="flex flex-wrap gap-2">
              <UButton
                size="xs"
                @click="gameForm?.focus()"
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
          <LayoutDisclosure
            :title="t('armoury.character.rest')"
            :summary="restText(character)"
          >
            <div class="space-y-3 border-l border-accented pl-3 sm:pl-4">
              <p class="text-xs leading-5 text-muted">
                {{ t('armoury.character.restHelp') }}
              </p>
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
                  <ArmouryWholeNumberField
                    :model-value="character?.rest?.[resistance]"
                    :label="t('armoury.character.restFor', { name: resistanceName(resistance) })"
                    v-bind="REST_RANGE"
                    placeholder="–"
                    @update:model-value="setValue('rest', resistance, $event)"
                  />
                  <ArmouryWholeNumberField
                    :model-value="character?.maximum?.[resistance]"
                    :label="t('armoury.character.maximumFor', { name: resistanceName(resistance) })"
                    v-bind="MAXIMUM_RANGE"
                    placeholder="0"
                    @update:model-value="setValue('maximum', resistance, $event)"
                  />
                </template>
                <template
                  v-for="attribute in ITEM_ATTRIBUTES"
                  :key="attribute"
                >
                  <span>{{ labelParts(attribute).name }}</span>
                  <ArmouryWholeNumberField
                    :model-value="character?.attributes?.[attribute]"
                    :label="t('armoury.character.attributeFor', { name: labelParts(attribute).name })"
                    v-bind="ATTRIBUTE_RANGE"
                    placeholder="–"
                    @update:model-value="setAttribute(attribute, $event)"
                  />
                  <span />
                </template>
                <span>{{ t('armoury.needs.level') }}</span>
                <ArmouryWholeNumberField
                  :model-value="character?.level"
                  :label="t('armoury.needs.level')"
                  v-bind="LEVEL_RANGE"
                  placeholder="–"
                  @update:model-value="setLevel"
                />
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
            </div>
          </LayoutDisclosure>
        </div>
      </div>
    </template>

    <template #footer>
      <ArmouryResistanceTiles :rows="rows" />
    </template>
  </USlideover>
</template>
