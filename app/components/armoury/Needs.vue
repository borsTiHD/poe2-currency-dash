<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { bonusAttribute, type GearCharacter } from '~/utils/gearCharacter'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import { gearNeeds, gearStatOf, unmetNeeds, unreadNeeds, type GearNeed, type GearStats, type ReadGear } from '~/utils/gearStats'
import type { ItemRequirement } from '~/utils/itemText'

/** What the items need next to what they give. It never says whether that is enough: the page knows neither class nor passive tree. */
const props = defineProps<{
  /** Its tattoos can give attributes, too. */
  character?: GearCharacter
  counted: ReadGear[]
  sums: GearStats
  weaponSet: WeaponSet
  sets: Array<{ set: WeaponSet, gear: ReadGear[], sums: GearStats }>
}>()
defineEmits<{ open: [source: ReadGear] }>()

const { t, locale } = useI18n()
const { needName, valueText, sourceName } = useGearStatTexts()

const needs = computed(() => gearNeeds(props.counted))
const numberText = (value: number) => value.toLocaleString(locale.value)

/** What the gear gives of an attribute; a level comes from nowhere else. */
function givenText(requirement: ItemRequirement, sums: GearStats): string | undefined {
  if (requirement === 'level') return undefined
  const stat = gearStatOf(sums, requirement)
  const gear = stat?.values ? t('armoury.needs.given', { value: valueText(stat, stat) }) : t('armoury.needs.givenNothing')
  const tattoo = bonusAttribute(props.character, requirement)
  return tattoo ? t('armoury.needs.withTattoo', { gear, value: numberText(tattoo) }) : gear
}

/** A skill can change the weapon set at any time, so what the other ones need more is worth knowing. */
const others = computed(() => props.sets.filter(({ set }) => set !== props.weaponSet).flatMap(({ set, gear, sums }) => gearNeeds(gear)
  .filter(need => need.value > (needs.value.find(({ requirement }) => requirement === need.requirement)?.value ?? 0))
  .map(need => ({ set, need, given: givenText(need.requirement, sums) }))))

const all = computed(() => [...new Map([...props.counted, ...props.sets.flatMap(({ gear }) => gear)].map(source => [source.id, source])).values()])
const unmet = computed(() => unmetNeeds(all.value))
const unread = computed(() => unreadNeeds(all.value))
const hasSearches = computed(() => all.value.some(({ search }) => search))
const itemsOf = ({ sources }: GearNeed) => sources.map(source => ({ source, name: sourceName(source) }))
const LINK = 'cursor-pointer text-left break-words underline decoration-dotted underline-offset-2 hover:text-primary'
</script>

<template>
  <LayoutPanel
    :title="t('armoury.needs.title')"
    :subtitle="t('armoury.needs.subtitle')"
  >
    <div class="space-y-4 p-4 text-sm sm:p-5">
      <dl
        v-if="needs.length"
        class="divide-y divide-default border-y border-default"
      >
        <div
          v-for="need in needs"
          :key="need.requirement"
          class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2"
        >
          <dt>{{ needName(need.requirement) }}</dt>
          <dd class="text-right font-semibold text-highlighted tabular-nums">
            {{ numberText(need.value) }}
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
            {{ givenText(need.requirement, sums) }}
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
        v-if="others.length || unmet.length || unread.length || hasSearches"
        class="space-y-1.5 text-xs leading-5"
      >
        <li
          v-for="{ set, need, given } in others"
          :key="`${set}.${need.requirement}`"
        >
          {{ t('armoury.needs.otherSet', { set: WEAPON_SET_NAMES[set], what: needName(need.requirement), value: numberText(need.value), names: itemsOf(need).map(({ name }) => name).join(', ') }) }}
          <template v-if="given">
            {{ given }}.
          </template>
        </li>
        <li
          v-for="need in unmet"
          :key="`${need.sources[0]!.id}.${need.requirement}`"
        >
          <button
            type="button"
            :class="LINK"
            @click="$emit('open', need.sources[0]!)"
          >
            {{ sourceName(need.sources[0]!) }}
          </button>: {{ t('armoury.needs.unmet', { what: needName(need.requirement), value: numberText(need.value) }) }}
        </li>
        <li
          v-for="source in unread"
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
    </div>
  </LayoutPanel>
</template>
