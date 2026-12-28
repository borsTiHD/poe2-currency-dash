<script setup lang="ts">
import type { PriceCheckSearch } from '~/utils/priceCheck'
import { MAX_ITEM_TEXT_LENGTH, parseItemText } from '~/utils/itemText'
import {
  buildItemSearch,
  buildItemTradeQuery,
  canSearch,
  filterLimit,
  isStatFilter,
  TRADE_LOOSENESS_DEFAULT,
  TRADE_LOOSENESS_MAX,
  TRADE_LOOSENESS_MIN,
  TRADE_LOOSENESS_STEP,
  type CorruptedFilter,
  type ItemFilter,
  type ItemFilterGroup,
  type ItemSearchScope
} from '~/utils/tradeItemSearch'
import { buildTradeStatIndex, matchItemMods, type TradeStatIndex } from '~/utils/tradeStatMatch'

const search = defineModel<PriceCheckSearch | null>('search', { required: true })
const { t, locale } = useI18n()

const text = ref('')
const statIndex = shallowRef<TradeStatIndex | null>(null)
const statListDate = ref('')
const statsFailed = ref(false)

const parsed = computed(() => parseItemText(text.value))
const item = computed(() => parsed.value.ok ? parsed.value.item : null)
const problem = computed(() => parsed.value.ok || parsed.value.problem === 'empty' ? null : parsed.value.problem)

/** The stat list is only loaded once an item is pasted. */
async function loadStats() {
  if (statIndex.value) return
  statsFailed.value = false
  try {
    const file = await import('~~/shared/data/tradeStats.json')
    statListDate.value = file.default.updatedAt
    statIndex.value = buildTradeStatIndex(file.default)
  } catch {
    statsFailed.value = true
  }
}

const mods = computed(() => item.value && statIndex.value ? matchItemMods(item.value, statIndex.value) : null)
const model = computed(() => item.value && mods.value ? buildItemSearch(item.value, mods.value) : null)

const looseness = ref(TRADE_LOOSENESS_DEFAULT)
const scope = ref<ItemSearchScope>('category')
const corrupted = ref<CorruptedFilter>('any')
const minMatches = ref(0)
const selected = ref<Record<string, boolean>>({})
const limits = ref<Record<string, number | undefined>>({})

function resetLimits() {
  limits.value = Object.fromEntries((model.value?.filters ?? []).map(filter => [filter.key, filterLimit(filter, looseness.value)]))
}

watch(item, value => value && void loadStats())
watch(looseness, resetLimits)
watch(model, (value) => {
  if (!value) return
  selected.value = Object.fromEntries(value.filters.map(filter => [filter.key, filter.selected]))
  scope.value = value.item.rarity === 'normal' || !canSearch(value, 'category') ? 'base' : 'category'
  corrupted.value = 'any'
  minMatches.value = 0
  resetLimits()
}, { flush: 'sync' })

const GROUPS: ItemFilterGroup[] = ['property', 'total', 'mod', 'item']
const groups = computed(() => GROUPS
  .map(id => ({ id, filters: model.value?.filters.filter(filter => filter.group === id) ?? [] }))
  .filter(group => group.filters.length > 0))

const statCount = computed(() => model.value?.filters.filter(filter => isStatFilter(filter) && selected.value[filter.key]).length ?? 0)
/** 0 = all; a number that no longer fits the selection means all, too. */
const matchCount = computed(() => minMatches.value > 0 && minMatches.value < statCount.value ? minMatches.value : 0)
const matchOptions = computed(() => [
  { label: t('priceCheck.item.matchAll'), value: 0 },
  ...Array.from({ length: Math.max(0, statCount.value - 1) }, (_, i) => statCount.value - 1 - i)
    .map(count => ({ label: t('priceCheck.item.matchSome', { count, total: statCount.value }), value: count }))
])
const isUnique = computed(() => item.value?.rarity === 'unique')
const scopeOptions = computed(() => {
  const value = model.value
  if (!value) return []
  return [
    ...(canSearch(value, 'category') ? [{ label: t('priceCheck.item.scopeCategory', { name: value.item.itemClass }), value: 'category' }] : []),
    ...(canSearch(value, 'base') ? [{ label: t('priceCheck.item.scopeBase', { name: value.item.baseType ?? '' }), value: 'base' }] : [])
  ]
})
const corruptedOptions = computed(() => (['any', 'no', 'yes'] as const).map(value => ({ label: t(`priceCheck.item.corrupted.${value}`), value })))

const title = computed(() => item.value?.name ?? item.value?.baseType ?? item.value?.itemClass ?? '')
const subtitle = computed(() => {
  const value = item.value
  if (!value) return ''
  return [value.name ? value.baseType : undefined, value.itemClass, value.rarity === 'other' ? undefined : t(`tradeSearch.rarities.${value.rarity}`)]
    .filter(Boolean).join(' · ')
})

watchEffect(() => {
  const value = model.value
  if (!value || !scopeOptions.value.length) {
    search.value = null
    return
  }
  search.value = {
    title: title.value,
    query: buildItemTradeQuery(value, {
      scope: scope.value,
      corrupted: corrupted.value,
      limits: limits.value,
      selected: new Set(value.filters.filter(filter => selected.value[filter.key]).map(filter => filter.key)),
      minMatches: matchCount.value || undefined
    }),
    criteria: {
      baseType: value.item.baseType,
      name: isUnique.value ? value.item.name : undefined,
      rarity: value.item.rarity === 'other' ? 'any' : value.item.rarity
    }
  }
})

/** Kinds that need no note: ordinary mods, and the ones that are clear from the text or the item. */
const UNNAMED_KINDS = new Set<ItemFilter['kind']>(['explicit', 'skill', 'relic'])

function filterLabel(filter: ItemFilter): string {
  return filter.label ? t(`priceCheck.filters.${filter.label}`) : filter.text ?? ''
}

function formatValue(filter: ItemFilter): string {
  const value = filter.value?.toLocaleString(locale.value, { maximumFractionDigits: Math.max(1, filter.decimals) }) ?? ''
  return filter.percent && value ? `${value} %` : value
}

function setLimit(key: string, value: number | null | undefined) {
  limits.value = { ...limits.value, [key]: value ?? undefined }
}

/** An item can be pasted anywhere on the page, except while typing in another field. */
function onPaste(event: ClipboardEvent) {
  const target = event.target
  if (target instanceof HTMLElement && (target.isContentEditable || /^(?:INPUT|TEXTAREA)$/.test(target.tagName))) return
  const pasted = event.clipboardData?.getData('text/plain')
  if (!pasted?.trim()) return
  event.preventDefault()
  text.value = pasted.slice(0, MAX_ITEM_TEXT_LENGTH)
}

onMounted(() => document.addEventListener('paste', onPaste))
onBeforeUnmount(() => {
  document.removeEventListener('paste', onPaste)
  search.value = null
})
</script>

<template>
  <div>
    <div
      v-if="!item"
      class="space-y-3 p-4 sm:p-5"
    >
      <label
        for="price-check-item"
        class="block text-sm font-medium text-highlighted"
      >{{ t('priceCheck.item.pasteLabel') }}</label>
      <UTextarea
        id="price-check-item"
        v-model="text"
        :rows="8"
        :maxlength="MAX_ITEM_TEXT_LENGTH"
        :placeholder="t('priceCheck.item.pastePlaceholder')"
        :spellcheck="false"
        :aria-describedby="problem ? 'price-check-item-problem' : undefined"
        class="w-full font-mono text-xs"
      />
      <UAlert
        v-if="problem"
        id="price-check-item-problem"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :description="t(`priceCheck.item.problems.${problem}`)"
      />
      <p class="layout-hint text-xs leading-5 text-muted">
        {{ t('priceCheck.item.pasteHelp') }}
      </p>
    </div>

    <template v-else>
      <div class="flex items-start justify-between gap-3 border-b border-default p-4 sm:px-5">
        <div class="min-w-0">
          <h3 class="font-condensed text-lg font-semibold tracking-wide break-words text-highlighted">
            {{ title }}
          </h3>
          <p class="text-xs text-muted">
            {{ subtitle }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <PriceCheckModDetails
            v-if="model && mods && statIndex"
            :model="model"
            :mods="mods"
            :index="statIndex"
            :source="text"
            :list-date="statListDate"
          />
          <UButton
            color="neutral"
            variant="outline"
            size="xs"
            icon="i-lucide-clipboard-paste"
            @click="text = ''"
          >
            {{ t('priceCheck.item.other') }}
          </UButton>
        </div>
      </div>

      <div
        v-if="statsFailed"
        class="space-y-2 p-4 sm:p-5"
      >
        <UAlert
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="t('priceCheck.item.statsFailed')"
        />
        <UButton
          color="neutral"
          variant="outline"
          size="xs"
          @click="loadStats"
        >
          {{ t('priceCheck.item.retry') }}
        </UButton>
      </div>
      <p
        v-else-if="!model"
        class="p-4 text-sm text-muted sm:p-5"
      >
        {{ t('common.loading') }}
      </p>

      <template v-else>
        <div class="grid grid-cols-1 gap-4 border-b border-default p-4 sm:grid-cols-2 sm:p-5">
          <div class="space-y-2 sm:col-span-2">
            <div class="flex items-baseline justify-between gap-2 text-sm">
              <span
                id="price-check-looseness"
                class="font-medium text-highlighted"
              >{{ t('priceCheck.item.looseness') }}</span>
              <span class="font-mono tabular-nums text-highlighted">{{ looseness }} %</span>
            </div>
            <USlider
              v-model="looseness"
              :min="TRADE_LOOSENESS_MIN"
              :max="TRADE_LOOSENESS_MAX"
              :step="TRADE_LOOSENESS_STEP"
              aria-labelledby="price-check-looseness"
            />
            <p class="layout-hint text-xs text-muted">
              {{ t('priceCheck.item.loosenessHelp') }}
            </p>
          </div>
          <UFormField
            v-if="!isUnique && scopeOptions.length > 0"
            :label="t('priceCheck.item.scope')"
          >
            <USelect
              v-model="scope"
              :items="scopeOptions"
              value-key="value"
              label-key="label"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="t('priceCheck.item.corruptedLabel')">
            <USelect
              v-model="corrupted"
              :items="corruptedOptions"
              value-key="value"
              label-key="label"
              class="w-full"
            />
          </UFormField>
          <UFormField
            v-if="statCount > 1"
            :label="t('priceCheck.item.match')"
          >
            <USelect
              :model-value="matchCount"
              :items="matchOptions"
              value-key="value"
              label-key="label"
              class="w-full"
              @update:model-value="minMatches = Number($event)"
            />
          </UFormField>
        </div>

        <fieldset
          v-for="group in groups"
          :key="group.id"
          class="border-b border-default px-4 py-3 last:border-b-0 sm:px-5"
        >
          <legend class="sr-only">
            {{ t(`priceCheck.groups.${group.id}`) }}
          </legend>
          <p
            aria-hidden="true"
            class="mb-1 font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase"
          >
            {{ t(`priceCheck.groups.${group.id}`) }}
          </p>
          <ul>
            <li
              v-for="filter in group.filters"
              :key="filter.key"
              class="flex items-center gap-3 py-1.5"
            >
              <UCheckbox
                v-model="selected[filter.key]"
                class="min-w-0 flex-1"
                :ui="{ label: 'break-words whitespace-pre-line' }"
              >
                <template #label>
                  {{ filterLabel(filter) }}
                  <span
                    v-if="filter.kind && !UNNAMED_KINDS.has(filter.kind)"
                    class="text-xs text-dimmed"
                  >({{ t(`priceCheck.kinds.${filter.kind}`) }})</span>
                </template>
                <template
                  v-if="filter.sources.length > 1"
                  #description
                >
                  <span class="text-xs">{{ filter.sources.join(' · ') }}</span>
                </template>
              </UCheckbox>
              <template v-if="filter.value !== undefined">
                <span class="hidden shrink-0 text-xs text-dimmed tabular-nums sm:inline">{{ t('priceCheck.item.own', { value: formatValue(filter) }) }}</span>
                <UInputNumber
                  :model-value="limits[filter.key]"
                  :step-snapping="false"
                  :format-options="{ maximumFractionDigits: Math.max(1, filter.decimals) }"
                  :increment="false"
                  :decrement="false"
                  :disabled="!selected[filter.key]"
                  :aria-label="t(filter.upperBound ? 'priceCheck.item.maxFor' : 'priceCheck.item.minFor', { name: filterLabel(filter) })"
                  disable-wheel-change
                  size="sm"
                  class="w-24 shrink-0"
                  @update:model-value="setLimit(filter.key, $event)"
                />
              </template>
            </li>
          </ul>
        </fieldset>

        <div
          v-if="model.contained.length || model.unmatched.length"
          class="space-y-1.5 px-4 py-3 text-xs leading-5 text-muted sm:px-5"
        >
          <p v-if="model.contained.length">
            {{ t('priceCheck.item.contained', { mods: model.contained.join(' · ') }) }}
          </p>
          <p v-if="model.unmatched.length">
            {{ t('priceCheck.item.unmatched', { mods: model.unmatched.map(mod => mod.text).join(' · ') }) }}
          </p>
        </div>
      </template>
    </template>
  </div>
</template>
