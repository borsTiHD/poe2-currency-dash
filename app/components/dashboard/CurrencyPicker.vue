<script setup lang="ts">
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import type { ResolvedLine } from '~/utils/rates'

interface SelectOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
  description?: string
}

defineProps<{
  currencyOptions: SelectOption[]
  lineById: Map<string, ResolvedLine>
  availableIdSet: Set<string>
  exchangeLoading: boolean
}>()

const selectedIds = defineModel<string[]>('selectedIds', { required: true })
const showExtreme = defineModel<boolean>('showExtreme', { required: true })

const emit = defineEmits<{
  selectDefaults: []
  clear: []
  toggle: [id: string]
}>()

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
            Currencies
          </h2>
          <p class="text-xs text-muted">
            Compare common currencies or search the full category list.
          </p>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            @click="emit('selectDefaults')"
          >
            Defaults
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            @click="emit('clear')"
          >
            Clear
          </UButton>
        </div>
      </div>
    </template>

    <div class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <label class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
          Selected currencies
        </label>
        <span class="text-[11px] text-dimmed tabular-nums">
          {{ selectedIds.length }} selected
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
        placeholder="Search and add currencies…"
        class="w-full"
      />
    </div>

    <div class="space-y-2">
      <p class="block text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        Quick picks
      </p>
      <div class="flex flex-wrap gap-2">
        <UButton
          v-for="id in QUICK_PICK_CURRENCY_IDS"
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

    <div class="rounded-lg border border-default/70 bg-muted/20 p-3 space-y-3">
      <label class="flex items-start gap-3 text-sm text-muted cursor-pointer select-none">
        <USwitch
          v-model="showExtreme"
          size="sm"
          class="mt-0.5"
        />
        <span>
          <span class="block text-sm text-highlighted">Show extreme-value currencies</span>
          <span class="block text-xs text-muted mt-0.5">
            Include items like Mirror of Kalandra. They can flatten other lines on a linear scale.
          </span>
        </span>
      </label>
    </div>

    <div class="space-y-2 border-t border-default/80 pt-4">
      <p class="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">
        Notes
      </p>
      <ul class="text-xs text-muted space-y-1.5 leading-5">
        <li class="flex gap-2">
          <span class="mt-1.5 size-1 rounded-full bg-(--ui-text-dimmed) shrink-0" />
          <span><span class="text-toned">Currency</span> contains common orbs like Divine, Exalted, and Chaos.</span>
        </li>
        <li class="flex gap-2">
          <span class="mt-1.5 size-1 rounded-full bg-(--ui-text-dimmed) shrink-0" />
          <span>Other categories (Fragments, Runes, Essences, Uncut Gems, etc.) load as separate cached requests.</span>
        </li>
      </ul>
    </div>
  </UCard>
</template>
