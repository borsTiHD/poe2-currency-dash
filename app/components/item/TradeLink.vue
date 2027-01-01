<script setup lang="ts">
import type { PriceCheckSearch } from '~/utils/priceCheck'

/** Panel of a page for the search on GGG Trade. */
defineProps<{ league: string, search: PriceCheckSearch | null }>()
const { t } = useI18n()
</script>

<template>
  <LayoutPanel accent>
    <div class="space-y-3 p-4">
      <h2 class="font-condensed text-base font-semibold tracking-[0.08em] break-words text-highlighted">
        {{ search?.title || t('item.tradeLink.title') }}
      </h2>
      <ItemTradeButton
        :league="league"
        :search="search"
      />
      <slot />
    </div>
    <p class="flex gap-2 border-t border-default px-4 py-3 text-xs leading-5 text-muted">
      <UIcon
        name="i-lucide-info"
        class="mt-0.5 size-3.5 shrink-0"
      />
      {{ t('item.tradeLink.disclaimer') }}
    </p>
  </LayoutPanel>
</template>
