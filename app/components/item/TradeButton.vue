<script setup lang="ts">
import type { PriceCheckSearch } from '~/utils/priceCheck'
import { buildTradeLink } from '~/utils/tradeLink'

/** Opens a prepared search on GGG Trade; nothing is sent from here. Show `item.tradeLink.disclaimer` next to it. */
const props = defineProps<{
  league: string
  search: PriceCheckSearch | null
  /** Another button next to it is the main one. */
  secondary?: boolean
}>()
const { t } = useI18n()
const demoBuild = useDemoBuild()
const demoFixture = useDemoFixtureInfo()

/** The league of the demo has another name than the real one its data comes from. */
const tradeLeague = computed(() => demoBuild ? demoFixture.league : props.league)
const link = ref<string | null>(null)

if (import.meta.client) {
  let latest = 0
  watch([() => props.search?.query, tradeLeague], async ([query, league]) => {
    const run = ++latest
    const next = query && league ? await buildTradeLink(league, query) : null
    if (run === latest) link.value = next
  }, { immediate: true })
}
</script>

<template>
  <UButton
    v-if="search && link"
    :to="link"
    target="_blank"
    rel="noopener noreferrer"
    :color="secondary ? 'neutral' : 'primary'"
    :variant="secondary ? 'outline' : 'solid'"
    size="lg"
    icon="i-lucide-external-link"
    class="w-full justify-center"
  >
    {{ t('item.tradeLink.open') }}
  </UButton>
  <p
    v-else
    class="text-sm text-muted"
  >
    {{ search && !league ? t('item.tradeLink.selectLeague') : t('item.tradeLink.empty') }}
  </p>
</template>
