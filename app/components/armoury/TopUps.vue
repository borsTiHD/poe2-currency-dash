<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useGearTexts } from '~/composables/useGearTexts'
import { useModTiers } from '~/composables/useModTiers'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import type { GearCharacter } from '~/utils/gearCharacter'
import type { GearPlace, WeaponSet } from '~/utils/gearSlots'
import type { ReadGear } from '~/utils/gearStats'
import { priceCheckSearch } from '~/utils/priceCheck'
import { findTopUps, replaceablePlaces, replacementFor } from '~/utils/resistanceTopUps'
import type { ResistanceRow } from '~/utils/resistances'

/** Where missing elemental resistances can come from: room on the items, or another item from GGG Trade. */
const props = defineProps<{
  counted: ReadGear[]
  rows: ResistanceRow[]
  character?: GearCharacter
  weaponSet: WeaponSet
  league: string
  /** The passive tree is not known, so less may be missing. */
  isPartial: boolean
}>()

const { t } = useI18n()
const { placeName } = useGearTexts()
const { entryName, sourceName } = useGearStatTexts()
const { resistanceName, percentText, givesText } = useResistanceTexts()
const { data: tiers, load } = useModTiers()
onMounted(load)

const topUps = computed(() => tiers.value && findTopUps(props.counted, props.rows, tiers.value))
const texts = computed(() => topUps.value
  ? [
      ...topUps.value.free.map(({ source, count, options }) => t('armoury.topUps.free', {
        name: sourceName(source),
        count,
        values: options.map(({ resistance, upTo }) => t('armoury.topUps.upTo', { name: resistanceName(resistance), value: percentText(upTo) })).join(', ')
      }, count)),
      ...topUps.value.low.map(({ source, resistance, value, tier, bestTier, upTo }) => t('armoury.topUps.low', {
        name: sourceName(source), resistance: resistanceName(resistance), value: percentText(value), tier, bestTier, upTo: percentText(upTo)
      }))
    ]
  : [])
const unclear = computed(() => topUps.value?.unclear.map(sourceName).join(', '))

const places = computed(() => tiers.value ? replaceablePlaces(props.counted, props.weaponSet, tiers.value) : [])
const place = ref<GearPlace>()
const options = computed(() => places.value.map((value) => {
  const current = props.counted.find(source => source.place === value)
  return { value, label: current ? `${placeName(value)} · ${entryName(current)}` : placeName(value) }
}))
const replacement = computed(() => tiers.value && place.value && places.value.includes(place.value)
  ? replacementFor(place.value, props.counted, props.character, tiers.value)
  : null)
</script>

<template>
  <div class="space-y-5 border-l border-accented pl-3 text-sm sm:pl-4">
    <p
      v-if="!tiers"
      role="status"
      class="text-muted"
    >
      {{ t('common.loading') }}
    </p>
    <template v-else>
      <section class="space-y-2">
        <ul
          v-if="texts.length"
          class="list-disc space-y-1.5 pl-5 marker:text-primary"
        >
          <li
            v-for="text in texts"
            :key="text"
          >
            {{ text }}
          </li>
        </ul>
        <p v-else>
          {{ t('armoury.topUps.none') }}
        </p>
        <p
          v-if="unclear"
          class="text-xs leading-5"
        >
          {{ t('armoury.topUps.unclear', { names: unclear }) }}
        </p>
        <p class="text-xs leading-5 text-muted">
          {{ t('armoury.topUps.help') }}
        </p>
      </section>

      <section class="space-y-2">
        <FilterField :label="t('armoury.topUps.replace')">
          <USelect
            v-model="place"
            :items="options"
            value-key="value"
            label-key="label"
            :placeholder="t('armoury.topUps.choose')"
            :aria-label="t('armoury.topUps.replace')"
            class="w-full max-w-sm"
          />
        </FilterField>
        <template v-if="replacement">
          <template v-if="replacement.search">
            <p>
              {{ t('armoury.topUps.needs', { values: givesText(replacement.needs) }) }}
              <template v-if="isPartial">
                {{ t('armoury.resistances.dropPartial') }}
              </template>
            </p>
            <p
              v-if="replacement.isMuch"
              class="text-xs leading-5"
            >
              {{ t('armoury.topUps.much') }}
            </p>
            <div class="max-w-sm">
              <ItemTradeButton
                :league="league"
                :search="priceCheckSearch(replacement.search)"
              />
            </div>
            <p class="text-xs leading-5 text-muted">
              {{ t('armoury.topUps.searchHelp') }} {{ t('armoury.search.disclaimer') }}
            </p>
          </template>
          <p v-else>
            {{ t('armoury.topUps.notNeeded') }}
          </p>
        </template>
      </section>
    </template>
  </div>
</template>
