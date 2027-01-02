<script setup lang="ts">
import type { useArmourySums } from '~/composables/useArmourySums'
import { useGearTexts } from '~/composables/useGearTexts'
import type { GearSelection, WornItem } from '~/composables/useGearView'
import { BENCH, JEWELS, type WeaponSet } from '~/utils/gearSlots'
import type { ReadGear } from '~/utils/gearStats'
import { MAX_GEAR_BENCH, type GearNotice } from '~/utils/gearStore'

/** Everything a set holds: the slots, jewels and the bench, with a search above and what is worth a look below. */
const props = defineProps<{
  title: string
  /** Worn items and all jewels. */
  worn: WornItem[]
  wishes: WornItem[]
  benched: WornItem[]
  weaponSet: WeaponSet
  /** Whether the sums count the wishes at the moment. */
  withWishes: boolean
  selection: GearSelection | null
  notices: GearNotice[]
  /** Ids of the items the character cannot use. */
  unusable: Set<string>
  /** Id of the entry that lights up. */
  flashed?: string | null
  searchable: boolean
  found: Set<string> | null
  results: ReturnType<typeof useArmourySums>['results']['value']
  /** The list of modifiers is still loading. */
  loading: boolean
  /** Only to look at: jewels and bench are left out while there are none, and nobody needs to know how many fit. */
  readonly?: boolean
}>()
defineEmits<{ 'pick': [selection: GearSelection], 'open': [source: ReadGear], 'update:weaponSet': [set: WeaponSet] }>()
const query = defineModel<string>('query', { required: true })

const { t } = useI18n()
const { placeName, noticeText } = useGearTexts()

const jewels = computed(() => props.worn.filter(({ place, isWish }) => place === JEWELS && !isWish))
/** Apart from the others, as they only count with the wishes and replace none of them. */
const wishedJewels = computed(() => props.worn.filter(({ place, isWish }) => place === JEWELS && isWish))
const noticedSlots = computed(() => props.notices.flatMap(notice => 'slot' in notice ? [notice.slot] : []))
const noticedJewels = computed(() => props.notices.flatMap(notice => notice.kind === 'jewelLimit' ? notice.entryIds : []))
</script>

<template>
  <LayoutPanel :title="title">
    <template
      v-if="$slots.info"
      #header
    >
      <LayoutPanelInfoTitle
        :title="title"
        :info-label="t('armoury.about')"
        open-on-click
      >
        <slot name="info" />
      </LayoutPanelInfoTitle>
    </template>
    <div class="space-y-5 p-3 sm:p-5">
      <ArmouryFinder
        v-if="searchable"
        v-model:query="query"
        :results="results"
        :loading="loading"
        @open="$emit('open', $event)"
      />
      <ArmouryInventory
        :worn="worn"
        :wishes="wishes"
        :weapon-set="weaponSet"
        :selection="selection"
        :flashed="flashed ?? null"
        :unusable="unusable"
        :noticed="noticedSlots"
        :found="found"
        @pick="$emit('pick', { place: $event })"
        @update:weapon-set="$emit('update:weaponSet', $event)"
      />
      <ArmouryEntryList
        v-if="jewels.length || !readonly"
        :title="t('armoury.jewels')"
        :label="placeName(JEWELS)"
        icon="i-lucide-gem"
        :entries="jewels"
        :empty="t('armoury.jewelsEmpty')"
        :selected="selection && 'jewel' in selection ? selection.jewel : undefined"
        :flashed="flashed ?? null"
        :unusable="unusable"
        :noticed="noticedJewels"
        :found="found"
        @pick="$emit('pick', { jewel: $event })"
      />
      <ArmouryEntryList
        v-if="wishedJewels.length"
        :title="t('armoury.wishedJewels')"
        :label="placeName(JEWELS)"
        icon="i-lucide-gem"
        :entries="wishedJewels"
        :note="t(withWishes ? 'armoury.wishedJewelsCounted' : 'armoury.wishedJewelsNotCounted')"
        :selected="selection && 'jewel' in selection ? selection.jewel : undefined"
        :flashed="flashed ?? null"
        :unusable="unusable"
        :found="found"
        @pick="$emit('pick', { jewel: $event })"
      />
      <ArmouryEntryList
        v-if="benched.length || !readonly"
        :title="t('armoury.bench.title')"
        :label="placeName(BENCH)"
        icon="i-lucide-archive"
        :entries="benched"
        :max="readonly ? undefined : MAX_GEAR_BENCH"
        :empty="t('armoury.bench.empty')"
        :selected="selection && 'bench' in selection ? selection.bench : undefined"
        :flashed="flashed ?? null"
        @pick="$emit('pick', { bench: $event })"
      />
      <ArmouryHints
        :texts="notices.map(noticeText)"
        class="border-t border-default pt-4"
      />
      <slot />
    </div>
  </LayoutPanel>
</template>
