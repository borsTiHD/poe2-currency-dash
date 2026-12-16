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
  <UCard :ui="{ body: 'space-y-4' }">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-base font-semibold text-highlighted">
          Currencies
        </h2>
        <p class="text-xs text-muted mt-0.5">
          Pick typical currencies or add any from the current category.
        </p>
      </div>
      <div class="flex items-center gap-1">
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

    <div class="space-y-1.5">
      <label class="text-xs font-medium text-muted">Selected currencies</label>
      <USelectMenu
        v-model="selectedIds"
        :items="currencyOptions"
        value-key="value"
        label-key="label"
        multiple
        searchable
        :loading="exchangeLoading"
        placeholder="Add currencies to compare…"
        class="w-full"
      />
    </div>

    <div class="flex flex-wrap gap-2">
      <UButton
        v-for="id in QUICK_PICK_CURRENCY_IDS"
        :key="id"
        size="xs"
        :color="isSelected(id) ? 'primary' : 'neutral'"
        :variant="isSelected(id) ? 'soft' : 'outline'"
        :disabled="!availableIdSet.has(id)"
        @click="emit('toggle', id)"
      >
        <span class="inline-flex items-center gap-1.5">
          <img
            v-if="lineById.get(id)?.image"
            :src="lineById.get(id)?.image"
            :alt="lineById.get(id)?.name ?? id"
            class="size-4 rounded object-contain"
            loading="lazy"
          >
          <span>{{ lineById.get(id)?.name ?? id }}</span>
        </span>
      </UButton>
    </div>

    <USeparator />

    <div class="space-y-2">
      <label class="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
        <USwitch
          v-model="showExtreme"
          size="sm"
        />
        Show extreme-value currencies (e.g. Mirror)
      </label>
      <p class="text-[11px] text-dimmed">
        Mirror of Kalandra and similar items can be orders of magnitude above other currencies and flatten the chart. Use log scale or hide them.
      </p>
    </div>

    <USeparator />

    <div class="space-y-2">
      <p class="text-xs font-medium text-muted">
        Category notes
      </p>
      <ul class="text-[11px] text-dimmed space-y-1 list-disc pl-4">
        <li><span class="text-muted">Currency</span>: Divine/Exalted/Chaos/Orbs (most common reference pair in PoE2).</li>
        <li><span class="text-muted">Fragments, Runes, SoulCores, Essences, UncutGems…</span> are separate poe.ninja types and require a separate request.</li>
        <li>Switching category loads that category's list (one cached server request).</li>
      </ul>
    </div>
  </UCard>
</template>
