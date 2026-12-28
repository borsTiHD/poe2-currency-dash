<script setup lang="ts">
import type { PriceCheckSearch } from '~/utils/priceCheck'
import { buildTradeLink } from '~/utils/tradeLink'

const props = defineProps<{ league: string, search: PriceCheckSearch | null }>()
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
  <section class="border border-t-2 border-default border-t-primary bg-elevated">
    <div class="space-y-3 p-4">
      <h2 class="font-condensed text-base font-semibold tracking-[0.08em] break-words text-highlighted">
        {{ search?.title || t('priceCheck.link.title') }}
      </h2>
      <UButton
        v-if="search && link"
        :to="link"
        target="_blank"
        rel="noopener noreferrer"
        color="primary"
        size="lg"
        icon="i-lucide-external-link"
        class="w-full justify-center"
      >
        {{ t('priceCheck.link.open') }}
      </UButton>
      <p
        v-else
        class="text-sm text-muted"
      >
        {{ search && !league ? t('priceCheck.selectLeague') : t('priceCheck.link.empty') }}
      </p>
      <slot />
    </div>
    <p class="flex gap-2 border-t border-default px-4 py-3 text-xs leading-5 text-muted">
      <UIcon
        name="i-lucide-info"
        class="mt-0.5 size-3.5 shrink-0"
      />
      {{ t('priceCheck.link.disclaimer') }}
    </p>
  </section>
</template>
