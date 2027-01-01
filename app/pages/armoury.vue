<script setup lang="ts">
import { useArmouryPage, type GearSelection } from '~/composables/useArmouryPage'
import { useArmourySums } from '~/composables/useArmourySums'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useGearTexts } from '~/composables/useGearTexts'
import { WEAPON_SET_NAMES, weaponSlot, weaponSlotOf, type GearPlace } from '~/utils/gearSlots'
import type { ReadGear } from '~/utils/gearStats'
import { placedEntries } from '~/utils/gearStore'
import { gearKindOf } from '~/utils/itemClasses'
import type { ItemEditorState } from '~/utils/itemEditor'
import { parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { scrollToElement } from '~/utils/scroll'

const { t } = useI18n()
const { placeName, setName } = useGearTexts()
const {
  store, loaded, unsaved, gearSet, worn, wishes, notices,
  selection, selected, wished, shown, marked, flashed, pick, setWeaponSet,
  decisions, decision, compared, takenSlots, take, takePasted, readingLinks, decidePlace, wearDecided, wishDecided, dismiss, wear, remove, edit,
  openSearch, awaitsWish, wishPlace, wishStarts, wishProblem, createWish, saveWish, dropWish, dropNewWish, closeLeftOut,
  isFull, openSet, createSet, copySet, renameSet, removeSet, exportSet, exportAll, importFile
} = useArmouryPage()

const {
  isEmpty, failed: sumsFailed, load: loadSums, hasWishes, withWishes, counted, sums, handsConflict, weaponSets, query, words, found, results
} = useArmourySums(() => gearSet.value)

/** Shared with the price check, which the trade links come from. */
const { league, settingsLoaded, typicalTargetId } = useDashboardSettings()
const { leaguesQuery, leagueOptions } = useLeagueSelection(league, settingsLoaded)

// An item is never meant for the note or the amount the cursor is still in.
useDocumentPaste({ text: takePasted, alsoFromField: text => parseItemText(text).ok, enabled: loaded })

const pasteOpen = ref(false)
async function takeTyped(text: string) {
  return loaded.value ? take(text) : null
}
// Also when the item was caught by the listener of the page.
watch([() => store.value, decision, flashed], () => {
  pasteOpen.value = false
})

const sets = computed(() => store.value.sets.map(set => ({ id: set.id, name: setName(store.value, set), count: placedEntries(set).length })))
const jewels = computed(() => worn.value.filter(({ place }) => place === 'jewels'))
const noticedSlots = computed(() => notices.value.flatMap(notice => 'slot' in notice ? [notice.slot] : []))
const noticedJewels = computed(() => notices.value.flatMap(notice => notice.kind === 'jewelLimit' ? notice.entryIds : []))
const noticeTexts = computed(() => notices.value.map((notice) => {
  if (notice.kind === 'quiverWithoutBow') return t('armoury.notices.quiverWithoutBow', { set: WEAPON_SET_NAMES[notice.set] })
  return t('armoury.notices.jewelLimit', { name: notice.name, count: notice.count, limit: notice.limit })
}))

/** Empty place that is open. */
const emptyPlace = computed(() => selection.value && 'place' in selection.value && !selected.value && !wished.value ? selection.value.place : null)
/** A two-handed weapon needs the other hand, too. */
const heldBy = computed(() => {
  const weapon = emptyPlace.value && weaponSlotOf(emptyPlace.value)
  if (!weapon || weapon.hand !== 'off') return undefined
  const main = [...worn.value, ...wishes.value].find(({ place }) => place === weaponSlot('main', weapon.set))
  return main && gearKindOf(main.itemClass) === 'twoHand' ? main.name : undefined
})
/** On small screens the item opens far below the gear, where nobody would see it. */
const details = useTemplateRef('details')
async function show(next: GearSelection) {
  pick(next)
  await nextTick()
  if (shown.value.length && details.value && details.value.getBoundingClientRect().top > window.innerHeight * 0.75) scrollToElement(details.value, 'start')
}

/** The wish of a slot is below its item, often out of sight. */
function showWish() {
  const panel = details.value?.querySelector<HTMLElement>('[data-wish]')
  panel?.focus({ preventScroll: true })
  scrollToElement(panel, 'start')
}
/** Opens an item or wish from the sums, which can be far away from it. */
async function openSource({ id, place, isWish }: ReadGear) {
  pick(place === 'jewels' ? { jewel: id } : { place })
  await nextTick()
  if (isWish && place !== 'jewels') showWish()
  else scrollToElement(details.value, 'start')
}
/** The button it came from is gone then, so the new wish gets the focus. */
async function addWish(place: GearPlace, state: ItemEditorState) {
  createWish(place, state)
  await nextTick()
  showWish()
}

const STEPS = ['copy', 'paste', 'look', 'wish'] as const

useSeoMeta({
  title: () => t('meta.armouryTitle'),
  description: () => t('meta.armouryDescription')
})
</script>

<template>
  <div>
    <LayoutPageHeader
      :title="t('armoury.title')"
      :subtitle="t('armoury.subtitle')"
      content-class="flex flex-col gap-5 py-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <div class="flex w-full flex-col gap-3 sm:flex-row sm:items-end lg:w-auto">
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
          @open="openSet"
          @create="createSet"
          @rename="renameSet"
          @copy="copySet"
          @remove="removeSet"
          @export-set="exportSet"
          @export-all="exportAll"
          @import="importFile"
        />
        <ArmouryPasteButton
          v-model:open="pasteOpen"
          :take="takeTyped"
        />
      </div>
    </LayoutPageHeader>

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

      <!-- On small screens the open item stays next to the slots and the sums come last. -->
      <div class="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[auto_1fr] lg:items-start">
        <LayoutPanel :title="t('armoury.gear')">
          <div class="space-y-5 p-3 sm:p-5">
            <ArmouryFinder
              v-if="loaded && !isEmpty"
              v-model:query="query"
              :results="results"
              :loading="!sums && !sumsFailed"
              @open="openSource"
            />
            <ArmouryInventory
              :worn="worn"
              :wishes="wishes"
              :weapon-set="gearSet.weaponSet"
              :selection="marked"
              :flashed="flashed"
              :noticed="noticedSlots"
              :found="found"
              @pick="show({ place: $event })"
              @update:weapon-set="setWeaponSet"
            />
            <ArmouryJewels
              :jewels="jewels"
              :selection="marked"
              :flashed="flashed"
              :noticed="noticedJewels"
              :found="found"
              @pick="show({ jewel: $event })"
            />
            <ul
              v-if="noticeTexts.length"
              class="space-y-1.5 border-t border-default pt-4 text-sm"
            >
              <li
                v-for="text in noticeTexts"
                :key="text"
                class="flex gap-2"
              >
                <UIcon
                  name="i-lucide-triangle-alert"
                  class="mt-0.5 size-4 shrink-0 text-warning"
                />
                {{ text }}
              </li>
            </ul>
            <p class="layout-hint text-xs leading-5 text-muted">
              {{ t('armoury.storage') }}
            </p>
          </div>
        </LayoutPanel>

        <div
          ref="details"
          class="min-w-0 scroll-mt-20 space-y-6 lg:row-span-2"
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
            :place="decision.kind === 'compare' ? decision.slot : undefined"
            :options="decision.options"
            :worn="compared"
            :taken="takenSlots"
            :left-out="decision.leftOut"
            :waiting="decisions.length - 1"
            @update:place="decidePlace"
            @wear="wearDecided"
            @wish="wishDecided"
            @cancel="dismiss"
          />
          <template v-else>
            <template
              v-for="{ worn: entry, search, leftOut } in shown"
              :key="entry.entry.id"
            >
              <ArmouryItemPanel
                :worn="entry"
                :search="search"
                :searching="openSearch === entry.entry.id"
                :league="league"
                :left-out="leftOut"
                :wish-problem="state => wishProblem(entry.place, state)"
                :data-wish="entry.isWish || undefined"
                :tabindex="entry.isWish ? -1 : undefined"
                class="scroll-mt-28 focus-visible:outline-none"
                :replaces="selected?.name"
                :words="words"
                @update:searching="openSearch = $event ? entry.entry.id : null"
                @edit="edit(entry, $event)"
                @wear="wear(entry)"
                @remove="remove(entry)"
                @save-wish="saveWish(entry, $event)"
                @drop-wish="dropWish(entry, $event)"
                @close-left-out="closeLeftOut(entry)"
              >
                <template
                  v-if="!entry.isWish"
                  #actions
                >
                  <UButton
                    color="neutral"
                    variant="outline"
                    size="xs"
                    :icon="wished ? 'i-lucide-bookmark' : 'i-lucide-bookmark-plus'"
                    @click="showWish"
                  >
                    {{ t(wished ? 'armoury.wish.show' : 'armoury.wish.add') }}
                  </UButton>
                </template>
                <ArmouryWishCheck
                  v-if="entry === wished && search && selected?.entry.source.kind === 'item'"
                  :text="selected.entry.source.text"
                  :search="search"
                  :exact="entry.entry.source.kind === 'item'"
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
            />
          </template>
        </div>

        <div
          v-if="loaded && !isEmpty"
          class="min-w-0 space-y-6"
        >
          <template v-if="sums">
            <ArmourySums
              v-model:with-wishes="withWishes"
              :sums="sums"
              :weapon-set="gearSet.weaponSet"
              :sets="weaponSets"
              :has-wishes="hasWishes"
              :hands-conflict="handsConflict"
              @open="openSource"
            />
            <ArmouryNeeds
              :counted="counted"
              :sums="sums"
              :weapon-set="gearSet.weaponSet"
              :sets="weaponSets"
              @open="openSource"
            />
          </template>
          <UAlert
            v-else-if="sumsFailed"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :title="t('armoury.sums.title')"
            :description="t('itemEditor.statsFailed')"
            :actions="[{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => void loadSums() }]"
          />
          <LayoutPanelLoading
            v-else
            :label="t('armoury.sums.loading')"
          />
        </div>
      </div>
    </UContainer>
  </div>
</template>
