<script setup lang="ts">
import { useArmouryPage, type GearSelection } from '~/composables/useArmouryPage'
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useGearTexts } from '~/composables/useGearTexts'
import { WEAPON_SET_NAMES, weaponSlot, weaponSlotOf, type GearSlotId } from '~/utils/gearSlots'
import { wornEntries } from '~/utils/gearStore'
import { gearKindOf } from '~/utils/itemClasses'
import { parseItemText } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { scrollToElement } from '~/utils/scroll'

const { t } = useI18n()
const { placeName, setName } = useGearTexts()
const {
  store, loaded, unsaved, gearSet, worn, notices,
  selection, selected, marked, flashed, pick, setWeaponSet,
  decisions, decision, compared, take, takePasted, readingLinks, decidePlace, wearDecided, dismiss, remove, edit,
  search, searching, wishProblem, saveWish, offerToSaveWish, leftOut, closeLeftOut,
  isFull, openSet, createSet, copySet, renameSet, removeSet, exportSet, exportAll, importFile
} = useArmouryPage()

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

const sets = computed(() => store.value.sets.map(set => ({ id: set.id, name: setName(store.value, set), count: wornEntries(set).length })))
const jewels = computed(() => worn.value.filter(({ place }) => place === 'jewels'))
const takenSlots = computed(() => Object.keys(gearSet.value.slots) as GearSlotId[])
const noticedSlots = computed(() => notices.value.flatMap(notice => 'slot' in notice ? [notice.slot] : []))
const noticedJewels = computed(() => notices.value.flatMap(notice => notice.kind === 'jewelLimit' ? notice.entryIds : []))
const noticeTexts = computed(() => notices.value.map((notice) => {
  if (notice.kind === 'quiverWithoutBow') return t('armoury.notices.quiverWithoutBow', { set: WEAPON_SET_NAMES[notice.set] })
  return t('armoury.notices.jewelLimit', { name: notice.name, count: notice.count, limit: notice.limit })
}))

/** Empty place that is open. */
const emptyPlace = computed(() => selection.value && 'place' in selection.value && !selected.value ? selection.value.place : null)
/** A two-handed weapon needs the other hand, too. */
const heldBy = computed(() => {
  const weapon = emptyPlace.value && weaponSlotOf(emptyPlace.value)
  if (!weapon || weapon.hand !== 'off') return undefined
  const main = worn.value.find(({ place }) => place === weaponSlot('main', weapon.set))
  return main && gearKindOf(main.itemClass) === 'twoHand' ? main.name : undefined
})
/** On small screens the item opens far below the gear, where nobody would see it. */
const details = useTemplateRef('details')
async function show(next: GearSelection) {
  pick(next)
  await nextTick()
  if (selected.value && details.value && details.value.getBoundingClientRect().top > window.innerHeight * 0.75) scrollToElement(details.value, 'start')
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

      <div class="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        <LayoutPanel
          :title="t('armoury.gear')"
          class="lg:sticky lg:top-20"
        >
          <div class="space-y-5 p-3 sm:p-5">
            <ArmouryInventory
              :worn="worn"
              :weapon-set="gearSet.weaponSet"
              :selection="marked"
              :flashed="flashed"
              :noticed="noticedSlots"
              @pick="show({ place: $event })"
              @update:weapon-set="setWeaponSet"
            />
            <ArmouryJewels
              :jewels="jewels"
              :selection="marked"
              :flashed="flashed"
              :noticed="noticedJewels"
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
          class="min-w-0 scroll-mt-20 space-y-6"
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
            :place="decision.kind === 'compare' ? decision.slot : undefined"
            :options="decision.options"
            :worn="compared"
            :taken="takenSlots"
            :left-out="decision.leftOut"
            :waiting="decisions.length - 1"
            @update:place="decidePlace"
            @wear="wearDecided"
            @cancel="dismiss"
          />
          <template v-else-if="selected">
            <ArmouryItemPanel
              :key="selected.entry.id"
              v-model:searching="searching"
              :worn="selected"
              :search="search"
              :league="league"
              :left-out="leftOut"
              :wish-problem="wishProblem"
              @edit="edit(selected, $event)"
              @remove="remove(selected)"
              @save-wish="saveWish(selected, $event)"
              @drop-wish="offerToSaveWish(selected, $event)"
              @close-left-out="closeLeftOut"
            />
            <ItemKnownPrices
              :league="league"
              :search="priceCheckSearch(search)"
              :target-id="typicalTargetId"
            />
          </template>
          <LayoutPanel
            v-else
            :title="emptyPlace ? placeName(emptyPlace) : t('armoury.start.title')"
          >
            <div class="space-y-4 p-4 sm:p-5">
              <template v-if="emptyPlace">
                <p class="text-sm">
                  {{ heldBy ? t('armoury.heldBy', { name: heldBy }) : t('armoury.emptyPlace') }}
                </p>
                <p class="text-sm text-muted">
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
        </div>
      </div>
    </UContainer>
  </div>
</template>
