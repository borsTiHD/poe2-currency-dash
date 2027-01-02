<script setup lang="ts">
import { useGearTexts } from '~/composables/useGearTexts'
import type { GearSelection, WornItem } from '~/composables/useGearView'
import { gearKindOf } from '~/utils/itemClasses'
import { charmLayout, FIXED_SLOTS, GEAR_LAYOUT, otherWeaponSlots, WEAPON_SET_NAMES, WEAPON_SETS, weaponSlot, weaponSlotOf, type GearSlotArea, type GearSlotId, type WeaponHand, type WeaponSet } from '~/utils/gearSlots'

/** Gear of a character, laid out like in the game. */
const props = defineProps<{
  worn: WornItem[]
  /** Wishes of the slots, also of those with an item. */
  wishes: WornItem[]
  weaponSet: WeaponSet
  selection: GearSelection | null
  /** Id of the entry that lights up. */
  flashed: string | null
  /** Places with something worth a look. */
  noticed: GearSlotId[]
  /** Ids of the items the character cannot use. */
  unusable: Set<string>
  /** Ids of the entries that fit the search, `null` while nobody searches. */
  found: Set<string> | null
}>()

const emit = defineEmits<{ 'pick': [place: GearSlotId], 'update:weaponSet': [set: WeaponSet] }>()
const { t } = useI18n()
const { placeName } = useGearTexts()

const ICONS: Record<string, string> = {
  main: 'i-lucide-sword',
  off: 'i-lucide-shield',
  helmet: 'i-lucide-hard-hat',
  body: 'i-lucide-shirt',
  gloves: 'i-lucide-hand',
  boots: 'i-lucide-footprints',
  belt: 'i-lucide-minus',
  amulet: 'i-lucide-medal',
  ring: 'i-lucide-circle',
  lifeFlask: 'i-lucide-flask-round',
  manaFlask: 'i-lucide-flask-round',
  charm: 'i-lucide-feather'
}

const wishes = computed(() => new Map(props.wishes.map(wish => [wish.place, wish])))
/** Without an item the wish keeps the slot free for it. */
const byPlace = computed(() => new Map([...props.wishes, ...props.worn].map(item => [item.place, item])))

interface ShownSlot {
  id: GearSlotId
  area: GearSlotArea
  icon: string
  worn?: WornItem
  wish?: WornItem
  heldBy?: WornItem
  badge?: string
}

function shownSlot(id: GearSlotId, area: GearSlotArea, badge?: string): ShownSlot {
  const weapon = weaponSlotOf(id)
  const worn = byPlace.value.get(id)
  const wish = worn?.isWish ? undefined : wishes.value.get(id)
  const main = weapon?.hand === 'off' && !worn ? byPlace.value.get(weaponSlot('main', weapon.set)) : undefined
  const heldBy = main && gearKindOf(main.itemClass) === 'twoHand' ? main : undefined
  return { id, area, icon: ICONS[weapon?.hand ?? id.replace(/\d$/, '')]!, worn, wish, heldBy, badge }
}

const slots = computed(() => [
  ...(['main', 'off'] as const).map(hand => shownSlot(weaponSlot(hand, props.weaponSet), GEAR_LAYOUT[hand])),
  ...FIXED_SLOTS.map(id => shownSlot(id, GEAR_LAYOUT[id])),
  ...charmLayout(slot => byPlace.value.has(slot)).map(({ slot, area }) => shownSlot(slot, area))
])
const otherWeapons = computed(() => otherWeaponSlots(props.weaponSet).map(({ slot, set, area }) => shownSlot(slot, area, WEAPON_SET_NAMES[set])))

/** The weapons of the other sets need two columns in front, which are only there when they are shown. */
function placed({ column, row, width, height }: GearSlotArea) {
  return { gridColumn: `calc(var(--gear-edge) + ${column}) / span ${width}`, gridRow: `${row} / span ${height}` }
}
function tabsPlace(hand: WeaponHand) {
  const { column, width } = GEAR_LAYOUT[hand]
  return placed({ column, width, row: 1, height: 1 })
}

function searchOf({ worn, wish }: ShownSlot): 'item' | 'wish' | 'none' | undefined {
  if (!props.found) return undefined
  if (worn && props.found.has(worn.entry.id)) return 'item'
  return wish && props.found.has(wish.entry.id) ? 'wish' : 'none'
}

const isSelected = (id: GearSlotId) => Boolean(props.selection && 'place' in props.selection && props.selection.place === id)
const isUnusable = (worn?: WornItem) => Boolean(worn && props.unusable.has(worn.entry.id))
const hasWeapons = (set: WeaponSet) => byPlace.value.has(weaponSlot('main', set)) || byPlace.value.has(weaponSlot('off', set))
/** The tabs are above both hands like in the game; for keyboard and screen readers once is enough. */
const TABS: Array<{ hand: WeaponHand, repeated: boolean }> = [{ hand: 'main', repeated: false }, { hand: 'off', repeated: true }]
const GRID = 'grid grid-cols-16 gap-1 [--gear-edge:0] @md:grid-cols-20 @md:[--gear-edge:2]'
</script>

<template>
  <div class="@container">
    <div class="mx-auto max-w-104 space-y-1 @md:max-w-160">
      <div :class="GRID">
        <div
          v-for="{ hand, repeated } in TABS"
          :key="hand"
          role="group"
          :aria-label="t('armoury.weaponSet')"
          :aria-hidden="repeated || undefined"
          :style="tabsPlace(hand)"
          class="grid grid-cols-3 gap-px"
        >
          <button
            v-for="set in WEAPON_SETS"
            :key="set"
            type="button"
            :tabindex="repeated ? -1 : undefined"
            :aria-pressed="set === weaponSet"
            :aria-label="t('armoury.weaponSetNumber', { set: WEAPON_SET_NAMES[set] })"
            :title="t('armoury.weaponSetNumber', { set: WEAPON_SET_NAMES[set] })"
            class="relative h-8 cursor-pointer border font-condensed text-sm font-semibold transition-colors"
            :class="set === weaponSet ? 'border-primary bg-primary text-inverted' : 'border-default bg-default text-muted hover:text-highlighted'"
            @click="emit('update:weaponSet', set)"
          >
            {{ WEAPON_SET_NAMES[set] }}
            <span
              v-if="set !== weaponSet && hasWeapons(set)"
              class="absolute top-1 right-1 size-1 rounded-full bg-primary"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
      <div
        role="group"
        :aria-label="t('armoury.gear')"
        :class="GRID"
        class="aspect-square grid-rows-16 @md:aspect-5/4"
      >
        <ArmourySlot
          v-for="{ id, area, ...slot } in slots"
          :key="id"
          v-bind="slot"
          :style="placed(area)"
          :label="placeName(id)"
          :selected="isSelected(id)"
          :flashed="flashed !== null && [slot.worn, slot.wish].some(shown => shown?.entry.id === flashed)"
          :unusable="isUnusable(slot.worn)"
          :noticed="noticed.includes(id)"
          :search="searchOf({ id, area, ...slot })"
          @pick="emit('pick', id)"
        />
        <ArmourySlot
          v-for="{ id, area, ...slot } in otherWeapons"
          :key="id"
          v-bind="slot"
          :style="placed(area)"
          :label="placeName(id)"
          :unusable="isUnusable(slot.worn)"
          :noticed="noticed.includes(id)"
          :search="searchOf({ id, area, ...slot })"
          class="hidden @md:flex"
          :class="found ? '' : 'opacity-80'"
          @pick="emit('pick', id)"
        />
      </div>
    </div>
  </div>
</template>
