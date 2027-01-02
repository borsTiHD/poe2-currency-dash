<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { SetUnusableItem } from '~/utils/gearAttributes'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import { gearStatBlocks, type GearStats, type ReadGear } from '~/utils/gearStats'

/** What the gear gives together, and what is missing in these sums. */
const props = defineProps<{
  sums: GearStats
  weaponSet: WeaponSet
  /** Weapon sets with something in them. */
  sets: Array<{ set: WeaponSet, sums: GearStats }>
  /** Every wish counts instead of the item in its slot. */
  withWishes: boolean
  /** A two-handed weapon and something in the other hand are both counted. */
  handsConflict: boolean
  /** Items the game leaves out at the moment; their values are part of the sums all the same. */
  unusable: SetUnusableItem[]
}>()
defineEmits<{ open: [source: ReadGear] }>()

const { t } = useI18n()
const { gapText, sourceName } = useGearStatTexts()

const blocks = computed(() => gearStatBlocks(props.sums))
/** No column stays empty on wide screens. */
const columns = computed(() => ['', '', 'sm:grid-cols-2', 'sm:grid-cols-2 lg:grid-cols-3', 'sm:grid-cols-2 xl:grid-cols-4'][blocks.value.length])
const mods = computed(() => props.sums.stats.filter(({ group, label }) => group === 'gear' && !label))
const flasks = computed(() => props.sums.stats.filter(({ group }) => group === 'flask'))

const comparesSets = ref(false)
const canCompare = computed(() => props.sets.length > 1)
const setsId = useId()
const leftOutInGame = computed(() => props.unusable.filter(({ set }) => set === props.weaponSet || (comparesSets.value && canCompare.value)).map(({ source }) => source))

const gaps = computed(() => [...(props.handsConflict ? [t('armoury.sums.gaps.hands')] : []), ...props.sums.gaps.map(gapText)])
</script>

<template>
  <LayoutPanel
    :title="t('armoury.sums.title')"
    :subtitle="t('armoury.sums.subtitle')"
    header-class="flex flex-col items-start gap-3 sm:flex-row sm:justify-between"
  >
    <template
      v-if="canCompare"
      #actions
    >
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-columns-3"
        class="shrink-0"
        :aria-expanded="comparesSets"
        :aria-controls="setsId"
        @click="comparesSets = !comparesSets"
      >
        {{ t(comparesSets ? 'armoury.sums.hideSets' : 'armoury.sums.compareSets') }}
      </UButton>
    </template>

    <div class="space-y-5 p-4 sm:p-5">
      <p
        class="text-sm"
        role="status"
      >
        {{ t(withWishes ? 'armoury.sums.countsWishes' : 'armoury.sums.countsWorn', { set: WEAPON_SET_NAMES[weaponSet] }) }}
      </p>
      <p
        v-if="leftOutInGame.length"
        class="flex gap-2 text-sm"
      >
        <UIcon
          name="i-lucide-ban"
          class="mt-0.5 size-4 shrink-0 text-error"
        />
        {{ t('armoury.unusable.inSums', { names: [...new Set(leftOutInGame.map(sourceName))].join(', ') }) }}
      </p>

      <div
        v-if="comparesSets && canCompare"
        :id="setsId"
        class="max-w-3xl"
      >
        <ArmouryWeaponSets
          :sets="sets"
          :active="weaponSet"
        />
      </div>

      <ArmouryGapList :texts="gaps" />

      <div
        v-if="blocks.length"
        class="grid gap-x-8 gap-y-5"
        :class="columns"
      >
        <section
          v-for="{ block, stats } in blocks"
          :key="block"
          class="min-w-0 space-y-2"
        >
          <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
            {{ t(`armoury.sums.blocks.${block}`) }}
          </h3>
          <ul class="border-y border-default py-1">
            <ArmouryStatRow
              v-for="stat in stats"
              :key="stat.key"
              :stat="stat"
              @open="$emit('open', $event)"
            />
          </ul>
        </section>
      </div>
      <div
        v-if="mods.length || flasks.length"
        class="space-y-2"
      >
        <ArmouryStatSection
          v-if="mods.length"
          :title="t('armoury.sums.mods')"
          :help="t('armoury.sums.modsHelp')"
          :stats="mods"
          @open="$emit('open', $event)"
        />
        <ArmouryStatSection
          v-if="flasks.length"
          :title="t('armoury.sums.flasks')"
          :help="t('armoury.sums.flasksHelp')"
          :stats="flasks"
          @open="$emit('open', $event)"
        />
      </div>
      <p
        v-if="!sums.stats.length && !gaps.length"
        class="text-sm text-muted"
      >
        {{ t('armoury.sums.empty') }}
      </p>
    </div>
  </LayoutPanel>
</template>
