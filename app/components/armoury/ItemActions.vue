<script setup lang="ts">
import { copyText } from '~/utils/clipboard'
import type { GearSource } from '~/utils/gearStore'
import type { ItemEditorState } from '~/utils/itemEditor'
import { priceCheckSearch } from '~/utils/priceCheck'

/** Searches for an entry and its text. The slot is for a way to adjust the search. */
const props = defineProps<{
  source: GearSource
  /** Search for it, as soon as it is known. */
  search: ItemEditorState | null
  league: string
}>()

const { t } = useI18n()
const toast = useToast()

async function copyItem() {
  if (props.source.kind !== 'item') return
  const copied = await copyText(props.source.text)
  toast.add(copied
    ? { title: t('armoury.copied'), color: 'success', icon: 'i-lucide-check' }
    : { title: t('item.gameSearch.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
}
</script>

<template>
  <section
    v-if="search || source.kind === 'item'"
    class="space-y-2"
    :aria-label="t('item.tradeLink.title')"
  >
    <template v-if="search">
      <ItemTradeButton
        :league="league"
        :search="priceCheckSearch(search)"
      />
      <slot />
      <ItemGameSearch :state="search" />
    </template>
    <UButton
      v-if="source.kind === 'item'"
      color="neutral"
      variant="outline"
      icon="i-lucide-clipboard-copy"
      class="w-full justify-center"
      @click="copyItem"
    >
      {{ t('armoury.copy') }}
    </UButton>
    <p
      v-if="search"
      class="text-xs leading-5 text-muted"
    >
      {{ t('armoury.search.disclaimer') }}
    </p>
  </section>
</template>
