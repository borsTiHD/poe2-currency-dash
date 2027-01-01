<script setup lang="ts">
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import { HIGHEST_MAXIMUM_RESISTANCE, type Resistance } from '~/utils/resistanceRules'
import { isPossibleReading, type ResistanceReading, type ResistanceReadings, type ResistanceRow } from '~/utils/resistances'
import { scrollToElement } from '~/utils/scroll'

/** Values of the character window, from which the page works out what it does not know. */
const props = defineProps<{
  /** With the gear that is worn, without wishes. */
  rows: ResistanceRow[]
  stage: string
  weaponSet: WeaponSet
}>()
const emit = defineEmits<{ match: [readings: ResistanceReadings], cancel: [] }>()
/** What was typed in so far. */
const typed = defineModel<Partial<Record<Resistance, Partial<ResistanceReading>>>>({ required: true })

const { t } = useI18n()
const { resistanceName } = useResistanceTexts()
const id = useId()

const form = useTemplateRef('form')
onMounted(() => {
  form.value?.querySelector('input')?.focus({ preventScroll: true })
  scrollToElement(form.value)
})

/** Nothing can be worked out from a value an item sets on its own. */
const rows = computed(() => props.rows.map(({ resistance, isFixed }) => ({ resistance, isFixed, ...typed.value[resistance] })))
const isComplete = (entry: Partial<ResistanceReading>): entry is ResistanceReading => entry.total !== undefined
const isWrong = ({ total, shown }: Partial<ResistanceReading>) => total !== undefined && !isPossibleReading({ total, shown })
const missesTotal = ({ total, shown }: Partial<ResistanceReading>) => total === undefined && shown !== undefined
const problem = computed(() => rows.value.some(isWrong) ? t('armoury.match.wrong', { max: HIGHEST_MAXIMUM_RESISTANCE }) : rows.value.some(missesTotal) ? t('armoury.match.missesTotal') : '')
const canMatch = computed(() => !problem.value && rows.value.some(row => !row.isFixed && isComplete(row)))

function type(resistance: Resistance, side: keyof ResistanceReading, value: number | undefined) {
  typed.value = { ...typed.value, [resistance]: { ...typed.value[resistance], [side]: value } }
}

function match() {
  if (!canMatch.value) return
  emit('match', Object.fromEntries(rows.value.flatMap(row => !row.isFixed && isComplete(row) ? [[row.resistance, { total: row.total, shown: row.shown }]] : [])))
}
</script>

<template>
  <form
    ref="form"
    class="space-y-3 border border-accented p-3"
    :aria-labelledby="id"
    @submit.prevent="match"
  >
    <h5
      :id="id"
      class="text-sm font-medium text-highlighted"
    >
      {{ t('armoury.match.title') }}
    </h5>
    <ol class="list-decimal space-y-1 pl-5 text-xs leading-5 marker:text-primary">
      <li>{{ t('armoury.match.check', { stage, set: WEAPON_SET_NAMES[weaponSet] }) }}</li>
      <li>{{ t('armoury.match.open') }}</li>
      <li>{{ t('armoury.match.type') }}</li>
    </ol>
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
          <ArmouryPercentField
            :model-value="row.shown"
            :label="t('armoury.match.shownFor', { name: resistanceName(row.resistance) })"
            :invalid="isWrong(row)"
            placeholder="76"
            @update:model-value="type(row.resistance, 'shown', $event)"
          />
          <ArmouryPercentField
            :model-value="row.total"
            :label="t('armoury.match.totalFor', { name: resistanceName(row.resistance) })"
            :invalid="isWrong(row) || missesTotal(row)"
            placeholder="(88)"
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
    <div class="flex flex-wrap gap-2">
      <UButton
        type="submit"
        size="sm"
        icon="i-lucide-check"
        :disabled="!canMatch"
      >
        {{ t('armoury.match.apply') }}
      </UButton>
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </UButton>
    </div>
  </form>
</template>
