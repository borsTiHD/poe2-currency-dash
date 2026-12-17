<script setup lang="ts">
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import type { ResolvedLine } from '~/utils/rates'

interface SelectOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
  description?: string
}

const props = defineProps<{
  currencyOptions: SelectOption[]
  lineById: Map<string, ResolvedLine>
  availableIdSet: Set<string>
  exchangeLoading: boolean
}>()

const { t } = useI18n()
const selectedIds = defineModel<string[]>('selectedIds', { required: true })

const emit = defineEmits<{
  selectDefaults: []
  clear: []
  toggle: [id: string]
}>()

const availableQuickPicks = computed(() =>
  QUICK_PICK_CURRENCY_IDS.filter(id => props.availableIdSet.has(id))
)

function isSelected(id: string): boolean {
  return selectedIds.value.includes(id)
}
</script>

<template>
  <UCard
    :ui="{
      root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated overflow-hidden',
      header: 'p-4 sm:p-5 border-b border-default/80 bg-elevated/30',
      body: 'p-4 sm:p-5 space-y-5'
    }"
  >
    <template #header>
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-1">
          <h2 class="text-base font-semibold text-highlighted">
            {{ t('picker.title') }}
          </h2>
          <p class="text-xs text-muted">
            {{ t('picker.subtitle') }}
          </p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            @click="emit('selectDefaults')"
          >
            {{ t('picker.defaults') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            @click="emit('clear')"
          >
            {{ t('picker.clear') }}
          </UButton>
        </div>
      </div>
    </template>

    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
          {{ t('picker.selectedCurrencies') }}
        </label>
        <span class="text-[11px] text-dimmed tabular-nums">
          {{ t('picker.selectedCount', { count: selectedIds.length }) }}
        </span>
      </div>
      <USelectMenu
        v-model="selectedIds"
        :items="currencyOptions"
        value-key="value"
        label-key="label"
        multiple
        searchable
        :loading="exchangeLoading"
        :placeholder="t('picker.searchPlaceholder')"
        class="w-full"
      />
    </div>

    <div
      v-if="availableQuickPicks.length"
      class="space-y-2"
    >
      <p class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {{ t('picker.quickPicks') }}
      </p>
      <div class="flex flex-wrap gap-2">
        <UButton
          v-for="id in availableQuickPicks"
          :key="id"
          size="xs"
          :color="isSelected(id) ? 'primary' : 'neutral'"
          :variant="isSelected(id) ? 'soft' : 'outline'"
          :disabled="!availableIdSet.has(id)"
          class="rounded-lg"
          @click="emit('toggle', id)"
        >
          <span class="inline-flex items-center gap-1.5">
            <img
              v-if="lineById.get(id)?.image"
              :src="lineById.get(id)?.image"
              :alt="lineById.get(id)?.name ?? id"
              class="size-4 rounded-sm object-contain"
              loading="lazy"
            >
            <span>{{ lineById.get(id)?.name ?? id }}</span>
          </span>
        </UButton>
      </div>
    </div>

    <div class="space-y-2 border-t border-default/80 pt-4">
      <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        {{ t('picker.notes') }}
      </p>
      <ul class="text-xs text-muted space-y-1.5 leading-5">
        <li class="flex gap-2">
          <span class="mt-1.5 size-1 rounded-full bg-(--ui-text-dimmed) shrink-0" />
          <span>{{ t('picker.noteCurrency') }}</span>
        </li>
        <li class="flex gap-2">
          <span class="mt-1.5 size-1 rounded-full bg-(--ui-text-dimmed) shrink-0" />
          <span>{{ t('picker.noteOtherCategories') }}</span>
        </li>
      </ul>
    </div>
  </UCard>
</template>
