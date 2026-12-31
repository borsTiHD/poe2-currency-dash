<script setup lang="ts">
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { ARBITRAGE_CURRENCIES, ARBITRAGE_DEFAULTS, ARBITRAGE_EXTRA_FILTERS, ARBITRAGE_WINDOWS } from '~/utils/arbitrage'
import type { ArbitrageSettings } from '~/utils/arbitrage'
import { LOOP_PLAN_TOLERANCE } from '~/utils/arbitragePlan'

const settings = defineModel<ArbitrageSettings>({ required: true })
/** Shows the filters behind "More filters". */
const showFilters = defineModel<boolean>('expanded', { required: true })

const { t } = useI18n()

const baseLabel = computed(() => t(`arbitrage.currency.${settings.value.base}`))
const windowOptions = computed(() => ARBITRAGE_WINDOWS.map(value => ({ label: t('arbitrage.windowOption', { hours: value }), value })))
const viaOptions = computed(() => [
  { label: t('arbitrage.viaAll'), value: 'all' },
  ...ARBITRAGE_CURRENCIES.filter(currency => currency !== settings.value.base).map(currency => ({
    label: t('arbitrage.viaCurrency', { currency: t(`arbitrage.currency.${currency}`) }),
    value: currency,
    avatar: { src: TYPICAL_CURRENCY_META[currency].image, alt: TYPICAL_CURRENCY_META[currency].name }
  }))
])
</script>

<template>
  <LayoutPanel>
    <div class="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4">
      <FilterField
        :label="t('arbitrage.base')"
        group
      >
        <div class="flex">
          <UButton
            v-for="currency in ARBITRAGE_CURRENCIES"
            :key="currency"
            :color="settings.base === currency ? 'primary' : 'neutral'"
            :variant="settings.base === currency ? 'soft' : 'outline'"
            size="sm"
            :avatar="{ src: TYPICAL_CURRENCY_META[currency].image, alt: TYPICAL_CURRENCY_META[currency].name }"
            class="flex-1 justify-center rounded-none first:rounded-l-sm last:rounded-r-sm"
            @click="settings.base = currency"
          >
            {{ t(`arbitrage.currency.${currency}`) }}
          </UButton>
        </div>
      </FilterField>
      <FilterField :label="t('arbitrage.window')">
        <USelect
          v-model="settings.window"
          :items="windowOptions"
          class="w-full"
        />
      </FilterField>
      <FilterField :label="t('arbitrage.via')">
        <USelect
          v-model="settings.via"
          :items="viaOptions"
          class="w-full"
        />
      </FilterField>
      <FilterField :label="t('arbitrage.amount', { base: baseLabel })">
        <UFieldGroup class="w-full">
          <UTooltip :text="t('arbitrage.autoAmountHint', { tolerance: LOOP_PLAN_TOLERANCE * 100 })">
            <UButton
              :color="settings.autoAmount ? 'primary' : 'neutral'"
              :variant="settings.autoAmount ? 'soft' : 'outline'"
              icon="i-lucide-wand-sparkles"
              :aria-pressed="settings.autoAmount"
              @click="settings.autoAmount = !settings.autoAmount"
            >
              {{ t('arbitrage.cycle.auto') }}
            </UButton>
          </UTooltip>
          <UInputNumber
            v-if="!settings.autoAmount"
            v-model="settings.amount"
            :min="0.01"
            :max="1000000000"
            :step-snapping="false"
            :format-options="{ maximumFractionDigits: 2 }"
            :increment="false"
            :decrement="false"
            class="w-full"
          />
          <span
            v-else
            class="flex w-full items-center rounded-r-md border border-default px-2.5 text-xs text-muted"
          >{{ t('arbitrage.autoAmountActive') }}</span>
        </UFieldGroup>
      </FilterField>
    </div>
    <div class="flex flex-wrap items-center gap-3 border-t border-default px-4 py-2 sm:px-5">
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        :icon="showFilters ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'"
        @click="showFilters = !showFilters"
      >
        {{ t('arbitrage.moreFilters') }}
      </UButton>
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-lucide-rotate-ccw"
        class="ml-auto"
        @click="settings = { ...ARBITRAGE_DEFAULTS }"
      >
        {{ t('arbitrage.reset') }}
      </UButton>
    </div>
    <div
      v-if="showFilters"
      class="grid gap-x-6 gap-y-4 border-t border-default px-4 py-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-4"
    >
      <FilterField
        v-for="field in ARBITRAGE_EXTRA_FILTERS"
        :key="field"
        :label="t(`arbitrage.filters.${field}`, { base: baseLabel })"
      >
        <UInputNumber
          v-model="settings[field]"
          :min="0"
          :step-snapping="false"
          :format-options="{ maximumFractionDigits: 2 }"
          :increment="false"
          :decrement="false"
          class="w-full"
        />
        <p class="mt-1 text-[11px] leading-4 text-dimmed">
          {{ t(`arbitrage.filters.${field}Hint`) }}
        </p>
      </FilterField>
    </div>
  </LayoutPanel>
</template>
