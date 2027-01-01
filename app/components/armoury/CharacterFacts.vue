<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { hasBonus, type GearCharacter } from '~/utils/gearCharacter'
import { RESISTANCE_BONUSES, RESISTANCE_TRIALS, RESISTANCE_TRIALS_NAME, RESISTANCE_TRIALS_STAGE } from '~/utils/resistanceRules'

/** Progress and bonuses of somebody else's character, to read only. The rest is a column of the table. */
const props = defineProps<{ character?: GearCharacter }>()

const { t } = useI18n()
const { labelName } = useGearStatTexts()
const { givesText, characterText } = useResistanceTexts()

const facts = computed(() => [
  ...RESISTANCE_BONUSES.filter(({ id }) => hasBonus(props.character, id)).map(({ id, gives, stage, name }) => ({
    id, gives: givesText(gives), from: `${t(`armoury.character.stages.${stage}`)} · ${name}`
  })),
  ...RESISTANCE_TRIALS.flatMap(({ id, resistance, attribute, amount }) => {
    const reward = props.character?.trials?.[id]
    return reward
      ? [{ id, gives: reward === 'resistance' ? givesText({ [resistance]: amount }) : `+${amount} ${labelName(attribute)}`, from: `${t(`armoury.character.stages.${RESISTANCE_TRIALS_STAGE}`)} · ${RESISTANCE_TRIALS_NAME}` }]
      : []
  })
])
</script>

<template>
  <LayoutDisclosure
    :title="t('armoury.character.title')"
    :summary="characterText(character)"
  >
    <dl
      v-if="facts.length"
      class="divide-y divide-default border-y border-default text-sm"
    >
      <div
        v-for="{ id, gives, from } in facts"
        :key="id"
        class="flex flex-wrap justify-between gap-x-4 py-2"
      >
        <dt class="text-highlighted">
          {{ gives }}
        </dt>
        <dd class="text-xs leading-5 text-muted">
          {{ from }}
        </dd>
      </div>
    </dl>
    <p
      v-else
      class="text-sm text-muted"
    >
      {{ t('armoury.shared.noBonuses') }}
    </p>
  </LayoutDisclosure>
</template>
