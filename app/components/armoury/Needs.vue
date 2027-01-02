<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { requirementRow, type AttributeNote, type RequirementReport } from '~/utils/gearAttributes'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import type { GearNeed, GearNeedReport, ReadGear } from '~/utils/gearStats'
import type { ItemRequirement } from '~/utils/itemText'

/** What the items need, by which of them, and where the attributes come from. Whether it is enough is only known with the values of the game. */
const props = defineProps<{
  counted: ReadGear[]
  report: GearNeedReport
  requirements: RequirementReport
  sets: Array<{ set: WeaponSet, report: RequirementReport }>
  /** Lines that leave the attributes open. */
  notes: AttributeNote[]
}>()
defineEmits<{ open: [source: ReadGear] }>()

const { t } = useI18n()
const { needName, wholeText, givenText, attributeNoteText, sourceName } = useGearStatTexts()

/** What the character has, as far as it is known, and where it comes from. */
function ownText(report: RequirementReport, requirement: ItemRequirement): string | undefined {
  const row = requirementRow(report, requirement)
  const given = givenText(row)
  if (row.have === undefined) return given
  const have = t('armoury.needs.have', { value: wholeText(row.have, row.limit) })
  return given ? `${have}: ${given}` : have
}
const isKnown = computed(() => props.requirements.rows.some(({ have }) => have !== undefined))
const others = computed(() => props.report.others.map(({ set, need }) => ({
  set,
  need,
  given: ownText(props.sets.find(entry => entry.set === set)?.report ?? props.requirements, need.requirement)
})))
const hasSearches = computed(() => props.counted.some(({ search }) => search))
const itemsOf = ({ sources }: GearNeed) => sources.map(source => ({ source, name: sourceName(source) }))
const LINK = 'cursor-pointer text-left break-words underline decoration-dotted underline-offset-2 hover:text-primary'
</script>

<template>
  <section class="space-y-3">
    <div>
      <h3 class="font-medium text-highlighted">
        {{ t('armoury.needs.title') }}
      </h3>
      <p class="text-xs leading-5 text-muted">
        {{ t(isKnown ? 'armoury.needs.subtitleKnown' : 'armoury.needs.subtitle') }}
      </p>
    </div>
    <dl
      v-if="report.needs.length"
      class="divide-y divide-default border-y border-default"
    >
      <div
        v-for="need in report.needs"
        :key="need.requirement"
        class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2"
      >
        <dt>{{ needName(need.requirement) }}</dt>
        <dd class="text-right font-semibold text-highlighted tabular-nums">
          {{ wholeText(need.value) }}
        </dd>
        <dd class="text-xs leading-5 text-muted">
          <button
            v-for="{ source, name } in itemsOf(need)"
            :key="source.id"
            type="button"
            :class="LINK"
            class="block"
            @click="$emit('open', source)"
          >
            {{ name }}
          </button>
        </dd>
        <dd class="text-right text-xs leading-5 text-muted">
          {{ ownText(requirements, need.requirement) }}
        </dd>
      </div>
    </dl>
    <p
      v-else
      class="text-muted"
    >
      {{ t('armoury.needs.none') }}
    </p>
    <ul
      v-if="others.length || requirements.unusable.length || notes.length || report.unmet.length || report.unread.length || hasSearches"
      class="space-y-1.5 text-xs leading-5"
    >
      <li v-if="requirements.unusable.length">
        {{ t('armoury.needs.excluded', { names: requirements.unusable.map(sourceName).join(', ') }) }}
      </li>
      <li
        v-for="(note, index) in notes"
        :key="index"
      >
        {{ attributeNoteText(note) }}
      </li>
      <li
        v-for="{ set, need, given } in others"
        :key="`${set}.${need.requirement}`"
      >
        {{ t('armoury.needs.otherSet', { set: WEAPON_SET_NAMES[set], what: needName(need.requirement), value: wholeText(need.value), names: itemsOf(need).map(({ name }) => name).join(', ') }) }}
        <template v-if="given">
          {{ given }}.
        </template>
      </li>
      <li
        v-for="need in report.unmet"
        :key="`${need.sources[0]!.id}.${need.requirement}`"
      >
        <button
          type="button"
          :class="LINK"
          @click="$emit('open', need.sources[0]!)"
        >
          {{ sourceName(need.sources[0]!) }}
        </button>: {{ t('armoury.needs.unmet', { what: needName(need.requirement), value: wholeText(need.value) }) }}
      </li>
      <li
        v-for="source in report.unread"
        :key="source.id"
      >
        {{ t('armoury.needs.unread', { name: sourceName(source), text: source.pasted!.item.requires! }) }}
      </li>
      <li
        v-if="hasSearches"
        class="text-muted"
      >
        {{ t('armoury.needs.searches') }}
      </li>
    </ul>
  </section>
</template>
