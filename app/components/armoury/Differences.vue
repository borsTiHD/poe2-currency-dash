<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useGearTexts } from '~/composables/useGearTexts'
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { useTradeStats } from '~/composables/useTradeStats'
import { deltaSign, gearStatChanges, readSwap, swapSums, swapWarnings, unknownInSwap, wantsValues, type GearStatChange, type GearSwapScope, type SwapWarning } from '~/utils/gearCompare'
import { JEWELS, WEAPON_SET_NAMES, weaponSlotOf, type GearPlace, type WeaponSet } from '~/utils/gearSlots'
import { hasLimits, isFlaskPlace, readGearSet, usedWeaponSets } from '~/utils/gearStats'
import { placedEntries, type GearRole, type GearSet } from '~/utils/gearStore'
import { changeClass } from '~/utils/rates'

/** What changes in a set: values with their difference, and what to look at before. It never says which side is better. */
const props = defineProps<{
  before: GearSet
  after: GearSet
  /** Where the new item comes. */
  place: GearPlace
  role: GearRole
}>()
defineEmits<{ enterValues: [] }>()

const { t, locale } = useI18n()
const { noticeText } = useGearTexts()
const { labelName, needName, sourceName, statCell, deltaText, gapText, shortageText, causeText, withSet } = useGearStatTexts()
const { dropText } = useResistanceTexts()
const { data: list, failed, load } = useTradeStats()
onMounted(load)

// Which gear counts

/** Weapons count with their own set, everything else with every set. */
const ownSet = computed(() => props.place === JEWELS ? undefined : weaponSlotOf(props.place)?.set)
const usedSets = computed(() => list.value ? usedWeaponSets(readGearSet(props.after, list.value)) : [])
const chosenSet = ref<WeaponSet>()
const weaponSet = computed(() => ownSet.value ?? chosenSet.value ?? props.after.weaponSet)
const swap = computed(() => list.value && readSwap(props.before, props.after, weaponSet.value, list.value, props.role))

// A wish changes nothing that is worn, and flasks are never part of the other values.
const hasScopes = computed(() => props.role === 'worn' && !isFlaskPlace(props.place))
/** Kept for the next comparison as soon as the visitor has chosen. */
const chosenScope = useState<GearSwapScope | null>('armoury-swap-scope', () => null)
const scope = computed<GearSwapScope>({
  get: () => {
    if (!hasScopes.value) return 'item'
    // One item against another only says everything when nothing else goes and something was there.
    return chosenScope.value ?? (swap.value?.gone.length === 1 ? 'item' : 'gear')
  },
  set: (value) => {
    chosenScope.value = value
  }
})
const scopes = computed(() => (['item', 'gear'] as const).map(value => ({ value, label: t(`armoury.swap.scopes.${value}`) })))
const sets = computed(() => usedSets.value.map(value => ({ value, label: WEAPON_SET_NAMES[value] })))

// What it shows

const unknown = computed(() => swap.value ? unknownInSwap(swap.value).map(source => t(source.pasted ? 'armoury.sums.gaps.unidentified' : 'armoury.sums.gaps.unreadable', { name: sourceName(source) })) : [])
const sums = computed(() => swap.value && swapSums(swap.value, scope.value, props.place))
const changes = computed(() => sums.value ? gearStatChanges(...sums.value) : [])
/** What is missing on both sides alike makes no difference. */
const gaps = computed(() => {
  const changed = new Set([...swap.value?.gone ?? [], ...swap.value?.added ?? []].map(({ id }) => id))
  return [...new Set((sums.value ?? []).flatMap(side => side.gaps).filter(({ source }) => changed.has(source.id)).map(gapText))]
})
const columns = computed(() => [
  { label: t(props.role === 'wish' ? 'armoury.swap.soFar' : scope.value === 'gear' ? 'armoury.swap.before' : 'armoury.compare.worn') },
  { label: t(scope.value === 'gear' ? 'armoury.swap.after' : 'armoury.compare.new') },
  { label: t('armoury.swap.difference') }
])
function differenceCell(change: GearStatChange) {
  if (change.only) return { text: t(`armoury.swap.only.${change.only}`), class: 'text-muted' }
  if (!change.delta) return { text: t('armoury.swap.open'), class: 'text-muted' }
  return { text: deltaText(change.stat, change.delta), class: changeClass(deltaSign(change)) }
}
const rows = computed(() => changes.value.map(change => ({ stat: change.stat, cells: [...[0, 1].map(at => statCell(change.columns[at])), differenceCell(change)] })))

/** Another item goes, too, which the comparison of the two items does not know. */
const alsoGone = computed(() => scope.value === 'item' ? (swap.value?.gone ?? []).filter(({ place }) => place !== props.place).map(sourceName) : [])

const number = (value: number) => value.toLocaleString(locale.value, { maximumFractionDigits: 1 })
function warningText(warning: SwapWarning): string {
  if (warning.kind === 'notice') return noticeText(warning.notice)
  if (warning.kind === 'resistance') return dropText(warning)
  if (warning.kind === 'putOn') return t(`armoury.swap.warnings.${warning.isMaybe ? 'putOnMaybe' : 'putOn'}`, { missing: shortageText(warning.shortages, 'missing') })
  if (warning.kind === 'unusable') {
    const { item, isNew } = warning
    return [t(`armoury.swap.warnings.${isNew ? 'unusableNew' : 'unusable'}`, { name: sourceName(item.source), set: withSet(item), needs: shortageText(item.shortages, 'left') }), causeText(item)].filter(Boolean).join(' ')
  }
  const { requirement, value, sources } = warning.need
  const what = needName(requirement)
  if (warning.kind === 'attribute') return t('armoury.swap.warnings.attribute', { lost: number(warning.lost), what: labelName(warning.attribute), name: sourceName(sources[0]!), value: number(value) })
  return warning.kind === 'unmet' ? t('armoury.needs.unmet', { what, value: number(value) }) : t('armoury.swap.warnings.need', { what, value: number(value) })
}
const warnings = computed(() => swap.value && props.role === 'worn' ? swapWarnings(swap.value, props.after.character) : [])
/** Without anything in the slots there is no character yet to enter values for. */
const canEnterValues = computed(() => placedEntries(props.before).length > 0 && wantsValues(warnings.value, props.after.character))
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
        {{ t('armoury.swap.title') }}
      </h3>
      <ArmouryChoice
        v-if="hasScopes"
        v-model="scope"
        :label="t('armoury.swap.scope')"
        :options="scopes"
        size="xs"
      />
    </div>
    <div
      v-if="hasScopes && scope === 'gear' && !ownSet && sets.length > 1"
      class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
    >
      <span aria-hidden="true">{{ t('armoury.weaponSet') }}</span>
      <ArmouryChoice
        :model-value="weaponSet"
        :label="t('armoury.weaponSet')"
        :options="sets"
        size="xs"
        @update:model-value="chosenSet = $event"
      />
    </div>

    <ArmouryHints :texts="warnings.map(warningText)" />
    <UButton
      v-if="canEnterValues"
      color="neutral"
      variant="outline"
      icon="i-lucide-scan-eye"
      @click="$emit('enterValues')"
    >
      {{ t('armoury.character.fromGame') }}
    </UButton>

    <UAlert
      v-if="!swap && failed"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="t('itemEditor.statsFailed')"
      :actions="[{ label: t('itemEditor.retry'), color: 'neutral', variant: 'outline', onClick: () => void load() }]"
    />
    <USkeleton
      v-else-if="!swap"
      class="h-40 w-full"
      role="status"
      :aria-label="t('armoury.sums.loading')"
    />
    <div
      v-else-if="unknown.length"
      class="text-sm"
    >
      <p>{{ t('armoury.swap.unknown') }}</p>
      <p
        v-for="text in unknown"
        :key="text"
        class="mt-1 text-muted"
      >
        {{ text }}
      </p>
    </div>
    <template v-else>
      <p
        v-if="!rows.length"
        class="text-sm text-muted"
      >
        {{ t('armoury.swap.equal') }}
      </p>
      <ArmouryStatTable
        v-else
        :columns="columns"
        :rows="rows"
      >
        {{ role === 'wish' ? t('armoury.swap.help.wish') : t(`armoury.swap.help.${scope}`, { set: WEAPON_SET_NAMES[weaponSet] }) }}
        <template v-if="alsoGone.length">
          {{ t('armoury.swap.alsoGone', { names: alsoGone.join(', ') }) }}
        </template>
        <template v-if="hasLimits(changes)">
          {{ t('armoury.swap.limits') }}
        </template>
      </ArmouryStatTable>
      <ArmouryGapList :texts="gaps" />
    </template>
  </section>
</template>
