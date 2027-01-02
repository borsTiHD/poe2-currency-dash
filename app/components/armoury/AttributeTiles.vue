<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { RequirementRow } from '~/utils/gearAttributes'

/** Level and attributes of the character with what the items need; only the needs while nobody has told the values. */
const props = defineProps<{ rows: RequirementRow[] }>()

const { t } = useI18n()
const { labelParts, wholeText, givenText, needText } = useGearStatTexts()

const facts = computed(() => props.rows.map((row) => {
  const { requirement, have, limit, need } = row
  const fact = { key: requirement, label: requirement === 'level' ? t('armoury.needs.level') : labelParts(requirement).name }
  if (have === undefined) {
    return { ...fact, value: need === undefined ? '–' : wholeText(need), extra: need === undefined ? undefined : t('armoury.needs.neededShort'), note: givenText(row) }
  }
  const { text, class: noteClass } = needText(row)
  return { ...fact, value: wholeText(have, limit), note: text, noteClass }
}))
</script>

<template>
  <ArmouryFactTiles :facts="facts" />
</template>
