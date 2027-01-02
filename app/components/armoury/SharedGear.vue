<script setup lang="ts">
import type { TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { useArmourySums } from '~/composables/useArmourySums'
import { useGearDetails } from '~/composables/useGearDetails'
import { useGearTexts } from '~/composables/useGearTexts'
import { useGearView } from '~/composables/useGearView'
import { JEWELS } from '~/utils/gearSlots'
import type { GearSet } from '~/utils/gearStore'
import { priceCheckSearch } from '~/utils/priceCheck'

/** Somebody else's set to look at. What the visitor switches here only lasts while it is open. */
const props = defineProps<{ set: GearSet, league: string, targetId: TypicalCurrencyId }>()

const { t } = useI18n()
const { placeName } = useGearTexts()

const weaponSet = ref(props.set.weaponSet)
const gearSet = computed<GearSet>(() => ({ ...props.set, weaponSet: weaponSet.value }))
const { worn, wishes, benched, notices, selection, selected, wished, entries, show, setWeaponSet } = useGearView(() => gearSet.value, (next) => {
  weaponSet.value = next
})
const {
  isEmpty, isSearchable, failed, load, hasWishes, withWishes, counted, sums, wornGear, handsConflict, weaponSets, requirements, unusable, unusableIds, unusableOf, missingAgain, query, words, found, results
} = useArmourySums(() => gearSet.value)
const wornJewels = computed(() => worn.value.filter(({ place }) => place === JEWELS))
const { details, showPicked, showWish, openSource } = useGearDetails(show, () => entries.value.length > 0)
</script>

<template>
  <div class="space-y-6">
    <ArmouryCharacterBar
      v-if="!isEmpty"
      v-model:with-wishes="withWishes"
      :character="set.character"
      :weapon-set="weaponSet"
      :counted="counted"
      :sums="sums"
      :worn-gear="wornGear"
      :sets="weaponSets"
      :requirements="requirements"
      :unusable="unusable"
      :has-wishes="hasWishes"
      :hands-conflict="handsConflict"
      :failed="failed"
      :league="league"
      readonly
      @open="openSource"
      @retry="load"
    />

    <div class="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
      <ArmouryGearPanel
        v-model:query="query"
        :title="t('armoury.gear')"
        :worn="worn"
        :wishes="wishes"
        :benched="benched"
        :weapon-set="weaponSet"
        :with-wishes="withWishes"
        :selection="selection"
        :notices="notices"
        :unusable="unusableIds"
        :searchable="isSearchable"
        :found="found"
        :results="results"
        :loading="!sums && !failed"
        readonly
        @pick="showPicked"
        @open="openSource"
        @update:weapon-set="setWeaponSet"
      >
        <ArmourySpent
          :worn="worn"
          :benched="benched"
          :league="league"
          :target-id="targetId"
        />
      </ArmouryGearPanel>

      <div
        ref="details"
        tabindex="-1"
        role="group"
        :aria-label="t('armoury.details')"
        class="min-w-0 focus-visible:outline-none scroll-mt-20 space-y-6"
      >
        <template
          v-for="{ worn: entry, search } in entries"
          :key="entry.entry.id"
        >
          <ArmourySharedItem
            :worn="entry"
            :search="search"
            :league="league"
            :words="words"
            :data-wish="entry.isWish || undefined"
            :tabindex="entry.isWish ? -1 : undefined"
            class="scroll-mt-28 focus-visible:outline-none"
          >
            <template
              v-if="entry === selected && wished"
              #actions
            >
              <UButton
                color="neutral"
                variant="outline"
                icon="i-lucide-bookmark"
                @click="showWish"
              >
                {{ t('armoury.wish.show') }}
              </UButton>
            </template>
            <ArmouryUsability
              :unusable="unusableOf(entry.entry.id)"
              :shortages="missingAgain(entry.entry.id)"
            />
            <ArmouryWishCheck
              v-if="entry === wished && search && selected?.entry.source.kind === 'item'"
              :text="selected.entry.source.text"
              :search="search"
              :exact="entry.entry.source.kind === 'item'"
            />
            <ArmouryJewelCheck
              v-if="entry.isWish && entry.place === JEWELS && search"
              :search="search"
              :jewels="wornJewels"
              :exact="entry.entry.source.kind === 'item'"
            />
          </ArmourySharedItem>
          <ItemKnownPrices
            :league="league"
            :search="priceCheckSearch(search)"
            :target-id="targetId"
          />
        </template>
        <LayoutPanel
          v-if="!entries.length"
          :title="selection && 'place' in selection ? placeName(selection.place) : t('armoury.details')"
        >
          <p class="p-4 text-sm sm:p-5">
            {{ t('armoury.emptyPlace') }}
          </p>
        </LayoutPanel>
      </div>
    </div>

    <ArmourySums
      v-if="!isEmpty && sums"
      :sums="sums"
      :weapon-set="weaponSet"
      :sets="weaponSets"
      :with-wishes="withWishes"
      :hands-conflict="handsConflict"
      :unusable="unusable"
      @open="openSource"
    />
  </div>
</template>
