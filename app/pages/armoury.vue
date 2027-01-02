<script setup lang="ts">
import { useArmouryPage } from '~/composables/useArmouryPage'
import { useArmourySums } from '~/composables/useArmourySums'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useGearDetails } from '~/composables/useGearDetails'
import { useGearTexts } from '~/composables/useGearTexts'
import { useSharedSet } from '~/composables/useSharedSet'
import { BENCH, JEWELS, weaponSlot, weaponSlotOf, type GearPlace } from '~/utils/gearSlots'
import { allEntries, MAX_GEAR_SETS, type GearSet } from '~/utils/gearStore'
import { gearKindOf } from '~/utils/itemClasses'
import type { ItemEditorState } from '~/utils/itemEditor'
import { parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'

const { t } = useI18n()
const { placeName, setName } = useGearTexts()
const {
  store, loaded, unsaved, gearSet, worn, wishes, notices,
  benched, selection, selected, wished, shown, marked, flashed, pick, setWeaponSet,
  decisions, decision, compared, decided, otherHand, origin, takeOver, decidedEntry, decideTakeOver, decidedWish, takenSlots, take, takePasted, readingLinks,
  decidePlace, decideJewel, decideHands, wearDecided, benchDecided, wishDecided, dismiss, compareUnworn, wishBenched, wear, takeOff, remove, edit, setCharacter, matchCharacter, clearRest,
  version, decideVersion, openItem, saveItem, dropItem, resetItem,
  openSearch, awaitsWish, startWish, closeWishStart, wishPlace, wishStarts, wishProblem, createWish, saveWish, dropWish, dropNewWish, closeLeftOut,
  isFull, openSet, createSet, copySet, renameSet, removeSet, adoptSet, exportSet, exportShared, exportAll, importFile
} = useArmouryPage()

const {
  isEmpty, isSearchable, failed: sumsFailed, load: loadSums, hasWishes, withWishes, counted, sums, wornGear, handsConflict, weaponSets, requirements, unusable, unusableIds, unusableOf, missingAgain, query, words, found, results
} = useArmourySums(() => gearSet.value)

/** Shared with the price check, which the trade links come from. */
const { league, settingsLoaded, typicalTargetId } = useDashboardSettings()
const { leaguesQuery, leagueOptions } = useLeagueSelection(league, settingsLoaded)

/** Somebody else's set from the address, or the example; while it is open, nothing here may change the own ones. */
const { link, close: closeLink, openExample, addressOf } = useSharedSet()
const sharing = ref(false)
function adopt(given: GearSet) {
  if (adoptSet(given)) void closeLink()
}

// An item is never meant for the note or the amount the cursor is still in.
useDocumentPaste({ text: takePasted, alsoFromField: text => parseItemText(text).ok, enabled: () => loaded.value && !link.value })

const pasteOpen = ref(false)
async function takeTyped(text: string) {
  return loaded.value ? take(text) : null
}
// Also when the item was caught by the listener of the page.
watch([() => store.value, decision, flashed, link], () => {
  pasteOpen.value = false
})
watch(link, () => {
  sharing.value = false
})

const sets = computed(() => store.value.sets.map(set => ({ id: set.id, name: setName(store.value, set), count: allEntries(set).length })))
const wornJewels = computed(() => worn.value.filter(({ place }) => place === JEWELS))

/** Empty place that is open. */
const emptyPlace = computed(() => selection.value && 'place' in selection.value && !selected.value && !wished.value ? selection.value.place : null)
/** A two-handed weapon needs the other hand, too. */
const heldBy = computed(() => {
  const weapon = emptyPlace.value && weaponSlotOf(emptyPlace.value)
  if (!weapon || weapon.hand !== 'off') return undefined
  const main = [...worn.value, ...wishes.value].find(({ place }) => place === weaponSlot('main', weapon.set))
  return main && gearKindOf(main.itemClass) === 'twoHand' ? main.name : undefined
})
const { details, showPicked, showWish, openSource } = useGearDetails(pick, () => shown.value.length > 0)

/** A button that disappears with its panel must not send the keyboard back to the top of the page. */
watch([decision, wishPlace, () => shown.value.map(({ worn: { entry } }) => entry.id).join()], async () => {
  if (!details.value?.contains(document.activeElement)) return
  await nextTick()
  if (document.activeElement === document.body) details.value?.focus({ preventScroll: true })
})

/** Goes to the wish of the open slot, or to the ways to one. */
async function toWish() {
  if (!wished.value) startWish()
  await nextTick()
  showWish()
}

/** The button it came from is gone then, so the new wish gets the focus. */
async function addWish(place: GearPlace, state: ItemEditorState) {
  createWish(place, state)
  await nextTick()
  showWish()
}

/** Its settings can also be opened from a comparison. */
const characterBar = useTemplateRef('characterBar')

const STEPS = ['copy', 'paste', 'look', 'offer', 'wish'] as const

useSeoMeta({
  title: () => t('meta.armouryTitle'),
  description: () => t('meta.armouryDescription')
})
</script>

<template>
  <ArmourySharedSet
    v-if="link"
    v-model:league="league"
    :link="link"
    :league-options="leagueOptions"
    :leagues-loading="leaguesQuery.isLoading.value"
    :target-id="typicalTargetId"
    :full="isFull"
    @adopt="adopt"
    @close="closeLink"
  />
  <div v-else>
    <LayoutPageHeader
      :title="t('armoury.title')"
      :subtitle="t('armoury.subtitle')"
      content-class="flex flex-col gap-5 py-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <div class="w-full space-y-2 lg:w-auto">
        <div class="flex w-full flex-col gap-3 sm:flex-row sm:items-end">
          <FilterLeague
            v-model="league"
            class="w-full sm:w-52"
            :options="leagueOptions"
            :loading="leaguesQuery.isLoading.value"
          />
          <ArmourySetControls
            class="w-full sm:w-64"
            :sets="sets"
            :active="gearSet.id"
            :full="isFull"
            :shareable="!isEmpty"
            @open="openSet"
            @create="createSet"
            @rename="renameSet"
            @copy="copySet"
            @remove="removeSet"
            @share="sharing = true"
            @export-set="exportSet"
            @export-all="exportAll"
            @import="importFile"
          />
          <ArmouryPasteButton
            v-model:open="pasteOpen"
            :take="takeTyped"
          />
        </div>
        <p
          v-if="isFull"
          class="text-sm"
        >
          {{ t('armoury.sets.full', { max: MAX_GEAR_SETS }) }}
        </p>
      </div>
    </LayoutPageHeader>
    <ArmouryShareDialog
      v-model:open="sharing"
      :set="gearSet"
      :address-of="addressOf"
      @save="exportShared"
    />

    <UContainer class="space-y-6 py-6 lg:py-8">
      <UAlert
        v-if="unsaved"
        color="error"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="t('armoury.unsaved.title')"
        :description="t('armoury.unsaved.help')"
        :actions="[{ label: t('armoury.sets.exportAll'), icon: 'i-lucide-download', color: 'neutral', variant: 'outline', onClick: exportAll }]"
      />

      <ArmouryCharacterBar
        v-if="loaded && !isEmpty"
        ref="characterBar"
        :key="gearSet.id"
        v-model:with-wishes="withWishes"
        :character="gearSet.character"
        :weapon-set="gearSet.weaponSet"
        :counted="counted"
        :sums="sums"
        :worn-gear="wornGear"
        :sets="weaponSets"
        :requirements="requirements"
        :unusable="unusable"
        :has-wishes="hasWishes"
        :hands-conflict="handsConflict"
        :failed="sumsFailed"
        :league="league"
        @open="openSource"
        @retry="loadSums"
        @change="setCharacter"
        @match="matchCharacter(wornGear, $event)"
        @clear="clearRest"
      />

      <div class="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        <ArmouryGearPanel
          v-model:query="query"
          :title="t('armoury.gear')"
          :worn="worn"
          :wishes="wishes"
          :benched="benched"
          :weapon-set="gearSet.weaponSet"
          :with-wishes="withWishes"
          :selection="marked"
          :notices="notices"
          :flashed="flashed"
          :unusable="unusableIds"
          :searchable="loaded && isSearchable"
          :found="found"
          :results="results"
          :loading="!sums && !sumsFailed"
          @pick="showPicked"
          @open="openSource"
          @update:weapon-set="setWeaponSet"
        >
          <template #info>
            <p>{{ t('armoury.offerHint') }}</p>
            <p>{{ t('armoury.storage') }}</p>
          </template>
          <ArmourySpent
            v-if="loaded"
            :worn="worn"
            :benched="benched"
            :league="league"
            :target-id="typicalTargetId"
          />
        </ArmouryGearPanel>

        <div
          ref="details"
          tabindex="-1"
          role="group"
          :aria-label="t('armoury.details')"
          class="min-w-0 focus-visible:outline-none scroll-mt-20 space-y-6"
        >
          <p
            v-if="readingLinks"
            role="status"
            class="text-sm text-muted"
          >
            {{ t('armoury.readingLink') }}
          </p>
          <LayoutPanelLoading
            v-if="!loaded"
            :label="t('common.loading')"
          />
          <ArmouryComparison
            v-else-if="decision"
            :gear="decision.gear"
            :wish="decision.role === 'wish'"
            :entry="decidedEntry ?? decision.entry"
            :take-over="takeOver"
            :place="decision.kind === 'compare' ? decision.place : undefined"
            :options="decision.options"
            :worn="compared"
            :jewels="wornJewels"
            :other-hand="otherHand"
            :keeps-hands="decision.keepsHands"
            :version="version"
            :origin="origin"
            :wished="decidedWish"
            :before="gearSet"
            :after="decided"
            :taken="takenSlots"
            :left-out="decision.leftOut"
            :waiting="decisions.length - 1"
            :league="league"
            :target-id="typicalTargetId"
            @update:place="decidePlace"
            @update:jewel="decideJewel"
            @update:keeps-hands="decideHands"
            @update:version="decideVersion"
            @update:take-over="decideTakeOver"
            @wear="wearDecided"
            @bench="benchDecided"
            @wish="wishDecided"
            @cancel="dismiss"
            @enter-values="characterBar?.takeFromGame()"
          />
          <template v-else>
            <template
              v-for="{ worn: entry, search, target, leftOut } in shown"
              :key="entry.entry.id"
            >
              <ArmouryItemPanel
                :worn="entry"
                :search="search"
                :searching="openSearch === entry.entry.id"
                :editing="openItem === entry.entry.id"
                :league="league"
                :left-out="leftOut"
                :target="target"
                :wish-problem="state => entry.place === BENCH ? null : wishProblem(entry.place, state)"
                :data-wish="entry.isWish || undefined"
                :tabindex="entry.isWish ? -1 : undefined"
                class="scroll-mt-28 focus-visible:outline-none"
                :words="words"
                @update:searching="openSearch = $event ? entry.entry.id : null"
                @edit="edit(entry, $event)"
                @wear="wear(entry)"
                @bench="takeOff(entry)"
                @compare="compareUnworn(entry)"
                @wish="wishBenched(entry)"
                @remove="remove(entry)"
                @save-wish="saveWish(entry, $event)"
                @drop-wish="dropWish(entry, $event)"
                @close-left-out="closeLeftOut(entry)"
                @update:editing="openItem = $event ? entry.entry.id : null"
                @save-item="(text, before) => saveItem(entry, text, before)"
                @drop-item="(text, before) => dropItem(entry, text, before)"
                @reset-item="resetItem(entry)"
              >
                <template
                  v-if="!entry.isWish && entry.place !== BENCH"
                  #actions
                >
                  <UButton
                    color="neutral"
                    variant="outline"
                    :icon="wished ? 'i-lucide-bookmark' : 'i-lucide-bookmark-plus'"
                    @click="toWish"
                  >
                    {{ t(wished ? 'armoury.wish.show' : 'armoury.wish.add') }}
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
                  v-if="entry.isWish && entry.place === JEWELS && entry.entry.source.kind === 'wish' && search"
                  :search="search"
                  :jewels="wornJewels"
                />
              </ArmouryItemPanel>
              <ItemKnownPrices
                :league="league"
                :search="priceCheckSearch(search)"
                :target-id="typicalTargetId"
              />
            </template>
            <LayoutPanel
              v-if="!shown.length"
              :title="emptyPlace ? placeName(emptyPlace) : t('armoury.start.title')"
            >
              <div class="space-y-4 p-4 sm:p-5">
                <template v-if="emptyPlace">
                  <p class="text-sm">
                    {{ heldBy ? t('armoury.heldBy', { name: heldBy }) : t('armoury.emptyPlace') }}
                  </p>
                  <p
                    v-if="!awaitsWish"
                    class="text-sm text-muted"
                  >
                    {{ t('armoury.emptyPlaceHelp') }}
                  </p>
                </template>
                <ol
                  v-else
                  class="list-decimal space-y-2 pl-5 text-sm leading-6 marker:text-primary"
                >
                  <li
                    v-for="step in STEPS"
                    :key="step"
                  >
                    {{ t(`armoury.start.${step}`) }}
                  </li>
                </ol>
                <div
                  v-if="!emptyPlace && isEmpty"
                  class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-l-2 border-primary pl-3 text-sm"
                >
                  <p>{{ t('armoury.example.hint') }}</p>
                  <UButton
                    color="neutral"
                    variant="outline"
                    icon="i-lucide-eye"
                    @click="openExample"
                  >
                    {{ t('armoury.example.open') }}
                  </UButton>
                </div>
                <p
                  v-if="!emptyPlace"
                  class="text-xs leading-5 text-muted"
                >
                  {{ t('armoury.storage') }}
                </p>
              </div>
            </LayoutPanel>
            <ArmouryWishStart
              v-if="wishPlace"
              v-model:open="openSearch"
              v-model:awaits-item="awaitsWish"
              :place="wishPlace"
              :is-worn="Boolean(selected)"
              :starts="wishStarts"
              :league="league"
              :wish-problem="state => wishProblem(wishPlace!, state)"
              data-wish
              tabindex="-1"
              class="scroll-mt-28 focus-visible:outline-none"
              @create="addWish(wishPlace, $event)"
              @drop="dropNewWish(wishPlace, $event)"
              @close="closeWishStart"
            />
          </template>
        </div>
      </div>

      <ArmourySums
        v-if="loaded && !isEmpty && sums"
        :sums="sums"
        :weapon-set="gearSet.weaponSet"
        :sets="weaponSets"
        :with-wishes="withWishes"
        :hands-conflict="handsConflict"
        :unusable="unusable"
        @open="openSource"
      />
    </UContainer>
  </div>
</template>
