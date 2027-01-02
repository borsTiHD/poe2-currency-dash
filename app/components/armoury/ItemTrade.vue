<script setup lang="ts">
import type { ItemEditorState } from '~/utils/itemEditor'
import { priceCheckSearch } from '~/utils/priceCheck'

/** Search for an entry on GGG Trade. The slot is for a small button that belongs to it. */
defineProps<{
  search: ItemEditorState
  league: string
  /** Another button of the panel is the main one. */
  secondary?: boolean
}>()

const { t } = useI18n()
</script>

<template>
  <section
    class="space-y-1.5"
    :aria-label="t('item.tradeLink.title')"
  >
    <UFieldGroup
      size="lg"
      class="flex w-full"
    >
      <ItemTradeButton
        :league="league"
        :search="priceCheckSearch(search)"
        :secondary="secondary"
        class="min-w-0 flex-1"
      />
      <slot />
    </UFieldGroup>
    <p class="text-xs leading-5 text-muted">
      {{ t('armoury.search.disclaimer') }}
    </p>
  </section>
</template>
