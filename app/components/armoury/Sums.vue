<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { WEAPON_SET_NAMES, type WeaponSet } from '~/utils/gearSlots'
import type { GearStatGap, GearStats, ReadGear } from '~/utils/gearStats'

/** What the gear gives together, and what is missing in these sums. */
const props = defineProps<{
  sums: GearStats
  weaponSet: WeaponSet
  /** Weapon sets with something in them. */
  sets: Array<{ set: WeaponSet, sums: GearStats }>
  hasWishes: boolean
  /** A two-handed weapon and something in the other hand are both counted. */
  handsConflict: boolean
}>()
defineEmits<{ open: [source: ReadGear] }>()
/** Every wish counts instead of the item in its slot. */
const withWishes = defineModel<boolean>('withWishes', { required: true })

const { t } = useI18n()
const { sourceName } = useGearStatTexts()

const gear = computed(() => props.sums.stats.filter(({ group }) => group === 'gear'))
const values = computed(() => gear.value.filter(({ label }) => label))
const mods = computed(() => gear.value.filter(({ label }) => !label))
const flasks = computed(() => props.sums.stats.filter(({ group }) => group === 'flask'))

const comparesSets = ref(false)
const canCompare = computed(() => props.sets.length > 1)
const setsId = useId()

function gapText(gap: GearStatGap): string {
  const name = sourceName(gap.source)
  if (gap.kind === 'lines') return t('armoury.sums.gaps.lines', { name, lines: gap.lines.join(' · ') })
  if (gap.kind === 'someOf') return t('armoury.sums.gaps.someOf', { name, count: gap.count })
  if (gap.kind === 'sumOnly') return t(`armoury.sums.gaps.${gap.label}`, { name })
  return t(`armoury.sums.gaps.${gap.kind}`, { name })
}
const gaps = computed(() => [...(props.handsConflict ? [t('armoury.sums.gaps.hands')] : []), ...props.sums.gaps.map(gapText)])
</script>

<template>
  <LayoutPanel
    :title="t('armoury.sums.title')"
    :subtitle="t('armoury.sums.subtitle')"
  >
    <div class="space-y-5 p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <p
          class="text-sm"
          role="status"
        >
          {{ t(withWishes ? 'armoury.sums.countsWishes' : 'armoury.sums.countsWorn', { set: WEAPON_SET_NAMES[weaponSet] }) }}
        </p>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <USwitch
            v-if="hasWishes"
            v-model="withWishes"
            size="sm"
            :label="t('armoury.sums.withWishes')"
          />
          <UButton
            v-if="canCompare"
            color="neutral"
            variant="outline"
            size="xs"
            icon="i-lucide-columns-3"
            :aria-expanded="comparesSets"
            :aria-controls="setsId"
            @click="comparesSets = !comparesSets"
          >
            {{ t(comparesSets ? 'armoury.sums.hideSets' : 'armoury.sums.compareSets') }}
          </UButton>
        </div>
      </div>

      <div
        v-if="comparesSets && canCompare"
        :id="setsId"
      >
        <ArmouryWeaponSets
          :sets="sets"
          :active="weaponSet"
        />
      </div>

      <section
        v-if="gaps.length"
        :aria-label="t('armoury.sums.gaps.title')"
        class="border-l-2 border-warning pl-3 text-sm"
      >
        <h3 class="font-medium text-highlighted">
          {{ t('armoury.sums.gaps.title') }}
        </h3>
        <ul class="mt-1 space-y-1 text-xs leading-5">
          <li
            v-for="text in gaps"
            :key="text"
            class="break-words whitespace-pre-line"
          >
            {{ text }}
          </li>
        </ul>
      </section>

      <ArmouryStatList
        v-if="values.length"
        :stats="values"
        @open="$emit('open', $event)"
      />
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
