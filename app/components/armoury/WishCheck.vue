<script setup lang="ts">
import { useCopiedItem } from '~/composables/useCopiedItem'
import { itemClassOf } from '~/utils/itemClasses'
import { checkItem, type ConditionStatus, type ItemCondition, type ItemTrait } from '~/utils/itemCheck'
import type { ItemEditorState } from '~/utils/itemEditor'

/** What an item has of the things a search asks for, condition by condition. */
const props = defineProps<{
  /** Text of the item. */
  text: string
  search: ItemEditorState
  /** The wish is an item with exact values, not a search with limits. */
  exact?: boolean
  /** The item is not worn yet. */
  offer?: boolean
}>()

const { t, locale } = useI18n()
const copied = useCopiedItem(() => props.text)
const check = computed(() => copied.value && checkItem(copied.value, props.search))

const MARKS: Record<ConditionStatus, { icon: string, color: string }> = {
  met: { icon: 'i-lucide-check', color: 'text-success' },
  missed: { icon: 'i-lucide-x', color: 'text-error' },
  unclear: { icon: 'i-lucide-circle-help', color: 'text-muted' }
}

function wantedText({ min, max }: ItemCondition, show: (value: number) => string): string {
  const value = min ?? max
  if (props.exact && value !== undefined) return show(value)
  if (min !== undefined && max !== undefined) return t('armoury.check.range', { min: show(min), max: show(max) })
  if (min !== undefined) return t('armoury.check.atLeast', { value: show(min) })
  return max !== undefined ? t('armoury.check.atMost', { value: show(max) }) : t('armoury.check.there')
}
function ownText({ value, otherValue, found, status }: ItemCondition, show: (value: number) => string): string {
  if (value !== undefined) return otherValue === undefined ? show(value) : t('armoury.check.sureAndMaybe', { value: show(value), other: show(otherValue) })
  if (otherValue !== undefined) return t('armoury.check.maybe', { value: show(otherValue) })
  if (found) return t('armoury.check.there')
  return t(status === 'unclear' ? 'armoury.check.unknown' : 'armoury.check.notThere')
}
const conditions = computed(() => (check.value?.conditions ?? []).map((condition) => {
  const isPercent = condition.percent || condition.text?.includes('#%')
  const show = (value: number) => `${value.toLocaleString(locale.value, { maximumFractionDigits: 2 })}${isPercent ? ' %' : ''}`
  return {
    key: condition.key,
    status: condition.status,
    name: condition.label ? t(`itemEditor.filters.${condition.label}`) : condition.text ?? '',
    wanted: wantedText(condition, show),
    own: ownText(condition, show)
  }
}))

const traits = computed(() => (check.value?.traits ?? []).map(({ trait, status }) => {
  const { item } = copied.value!
  const { search } = props
  const corrupted = (isCorrupted: boolean) => t(`itemEditor.corrupted.${isCorrupted ? 'yes' : 'no'}`)
  const texts: Record<ItemTrait, [own: string | undefined, wanted: string | undefined]> = {
    class: [item.itemClass, itemClassOf(search.category)],
    baseType: [item.baseType, search.baseType],
    name: [item.name ?? item.magicName, search.name],
    rarity: [item.rarity === 'other' ? undefined : t(`tradeSearch.rarities.${item.rarity}`), t(`tradeSearch.rarities.${search.rarity}`)],
    corrupted: [corrupted(item.corrupted), corrupted(search.corrupted === 'yes')]
  }
  const [own, wanted] = texts[trait]
  return { key: trait, status, name: t(`armoury.check.traits.${trait}`), wanted: wanted ?? '', own: own || t('armoury.check.unknown') }
}))
const rows = computed(() => [...traits.value, ...conditions.value])
</script>

<template>
  <section
    v-if="check"
    class="@container border-b border-default p-4 sm:p-5"
    :aria-label="t(offer ? 'armoury.check.offerTitle' : 'armoury.check.title')"
  >
    <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
      {{ t(offer ? 'armoury.check.offerTitle' : 'armoury.check.title') }}
    </h3>
    <p class="mt-1 text-sm">
      <strong
        v-if="conditions.length"
        class="font-semibold text-highlighted"
      >{{ t('armoury.check.count', { met: check.met, count: conditions.length }) }}</strong>
      {{ t(`armoury.check.${offer ? 'offerResult' : 'result'}.${check.status}`) }}
      {{ check.minMatches ? t('armoury.check.some', { count: check.minMatches }) : '' }}
    </p>
    <ul
      v-if="rows.length"
      class="mt-3 divide-y divide-default border-y border-default text-sm"
    >
      <li
        v-for="row in rows"
        :key="row.key"
        class="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 py-2 @lg:grid-cols-[1rem_minmax(0,1fr)_auto]"
      >
        <UIcon
          :name="MARKS[row.status].icon"
          class="mt-0.5 size-4"
          :class="MARKS[row.status].color"
        />
        <div class="min-w-0">
          <p class="break-words whitespace-pre-line">
            {{ row.name }}
          </p>
          <p class="text-xs leading-5 text-muted">
            {{ t('armoury.check.values', { own: row.own, wanted: row.wanted }) }}
          </p>
        </div>
        <p class="col-start-2 text-xs leading-5 text-muted @lg:col-start-3">
          {{ t(`armoury.check.status.${row.status}`) }}
        </p>
      </li>
    </ul>
  </section>
</template>
