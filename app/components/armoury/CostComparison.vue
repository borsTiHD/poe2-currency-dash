<script setup lang="ts">
import { useCostRates } from '~/composables/useCostRates'
import { useGearTexts } from '~/composables/useGearTexts'
import { compareCosts, costCurrency } from '~/utils/gearCosts'
import type { GearCost } from '~/utils/gearStore'

/** What the items that go have cost next to the price of the new one, in the same currency. */
const props = defineProps<{
  /** More than one when a two-handed weapon takes the place of two items. */
  before: Array<{ name: string, cost?: GearCost }>
  after?: GearCost
  /** It comes from the item text and was not entered by the visitor. */
  isPrice: boolean
  league: string
  /** Currency to compare in when they differ. */
  targetId: string
}>()

const { t } = useI18n()
const { costText, roundedCostText } = useGearTexts()

const costs = computed(() => [...props.before.flatMap(({ cost }) => cost ?? []), ...(props.after ? [props.after] : [])])
const { rates, loading, failed } = useCostRates(() => props.league, () => costs.value)
const result = computed(() => compareCosts(props.before.map(({ cost }) => cost), props.after, rates.value, props.targetId))

/** Next to the cost as it was entered, unless that says the same. */
const converted = (cost?: GearCost, entered?: GearCost[]) => result.value.converted && cost && !(entered?.length === 1 && entered[0]!.currency === cost.currency)
  ? `≈ ${roundedCostText(cost)}`
  : undefined
const rows = computed(() => [
  ...props.before.map(({ name, cost }, at) => ({
    key: `before.${at}`,
    label: props.before.length > 1 ? t('armoury.costs.wornNamed', { name }) : t('armoury.compare.worn'),
    value: cost ? costText(cost) : t('armoury.costs.none'),
    about: props.before.length > 1 ? undefined : converted(result.value.before, cost && [cost])
  })),
  ...(props.before.length > 1 && result.value.before
    ? [{ key: 'sum', label: t('armoury.costs.together'), value: `${result.value.converted ? '≈ ' : ''}${roundedCostText(result.value.before)}`, about: undefined }]
    : []),
  {
    key: 'after',
    label: t(props.isPrice ? 'armoury.costs.price' : 'armoury.compare.new'),
    value: props.after ? costText(props.after) : t('armoury.costs.noPrice'),
    about: converted(result.value.after, props.after && [props.after])
  }
])
</script>

<template>
  <section
    v-if="costs.length"
    class="space-y-2"
  >
    <h3 class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
      {{ t('armoury.cost.label') }}
    </h3>
    <dl class="divide-y divide-default border-y border-default text-sm">
      <div
        v-for="row in rows"
        :key="row.key"
        class="flex items-start justify-between gap-4 py-1.5"
      >
        <dt class="min-w-0 break-words text-muted">
          {{ row.label }}
        </dt>
        <dd class="text-right text-highlighted tabular-nums">
          {{ row.value }}
          <span
            v-if="row.about"
            class="block text-xs text-muted"
          >{{ row.about }}</span>
        </dd>
      </div>
      <div
        v-if="result.difference"
        class="flex items-start justify-between gap-4 py-1.5 font-semibold"
      >
        <dt>{{ t('armoury.costs.difference') }}</dt>
        <dd class="text-right text-highlighted tabular-nums">
          {{ result.converted ? '≈ ' : '' }}{{ roundedCostText(result.difference, true) }}
        </dd>
      </div>
    </dl>
    <p
      class="text-xs leading-5 text-muted empty:hidden"
      role="status"
    >
      {{ loading ? t('armoury.costs.loading')
        : failed ? t('armoury.costs.failed', { league })
          : result.unknown.length ? t('armoury.costs.unknown', { currencies: result.unknown.map(id => costCurrency(id).name).join(', ') })
            : result.converted ? t('armoury.costs.today', { league }) : '' }}
    </p>
  </section>
</template>
