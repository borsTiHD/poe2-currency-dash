<script setup lang="ts">
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useLeagues } from '~/composables/usePoeApi'
import { useTradeStats } from '~/composables/useTradeStats'
import type { ItemEditorState } from '~/utils/itemEditor'
import { editorFromHash, editorFromQuery, editorToHash, isEditorHash, linkedItemText, packedItemOf } from '~/utils/itemEditorLink'
import { MAX_ITEM_TEXT_LENGTH } from '~/utils/itemText'
import { priceCheckSearch } from '~/utils/priceCheck'
import { compareText } from '~/utils/sort'
import { packText, unpackText } from '~/utils/textPacking'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const queryLeague = computed(() => typeof route.query.league === 'string' ? route.query.league.trim() : '')
const { league, settingsLoaded, typicalTargetId } = useDashboardSettings({ leagueOverride: queryLeague.value })
const leaguesQuery = useLeagues()

const leagueOptions = computed(() =>
  (leaguesQuery.data.value ?? [])
    .map(l => ({
      label: l.isCurrent ? t('common.currentLeague', { name: l.name }) : l.name,
      value: l.name
    }))
    .sort((a, b) => compareText(a.value, b.value))
)

const currentLeague = computed(() => {
  const leagues = leaguesQuery.data.value ?? []
  const current = leagues.filter(l => l.isCurrent)
  return current.find(l => !/^hc\b|^hardcore\b/i.test(l.name)) ?? current[0]
})

watch([settingsLoaded, queryLeague], ([loaded, linked]) => {
  if (loaded && linked) league.value = linked
}, { immediate: true })

watchEffect(() => {
  if (!settingsLoaded.value || queryLeague.value) return
  const leagues = leaguesQuery.data.value
  if (!leagues?.length) return
  if (league.value && leagues.some(l => l.name === league.value)) return
  const preferred = currentLeague.value
    ?? leagues.find(l => l.name.toLowerCase() === 'standard')
    ?? leagues[0]
  league.value = preferred?.name ?? ''
})

const editor = ref<ItemEditorState | null>(editorFromQuery(route.query))
const search = computed(() => priceCheckSearch(editor.value))
const { load: loadStats } = useTradeStats()

/** Opens the search of a link. The part behind `#` never reaches the server, so this only happens in the browser. */
let opening = false
async function openLink(hash: string) {
  if (!isEditorHash(hash)) return
  opening = true
  const [stats, itemText] = await Promise.all([loadStats(), unpackText(packedItemOf(hash), MAX_ITEM_TEXT_LENGTH)])
  if (route.hash !== hash) return
  opening = false
  editor.value = editorFromHash(hash, stats, itemText)
}

/**
 * Keeps the search in the address, so it can be shared and survives a reload. Written past the router, which would
 * look for an element of that name to scroll to; `current` keeps the address when it writes the entry itself.
 */
let left = false
let packed: { text: string, value: string | null } = { text: '', value: null }
async function syncAddress() {
  const text = linkedItemText(editor.value)
  if (text !== packed.text) packed = { text, value: text ? await packText(text) : null }
  // Another item in the meantime comes with its own call.
  if (opening || left || text !== linkedItemText(editor.value)) return
  const target = router.resolve({
    path: route.path,
    query: editor.value && league.value ? { league: league.value } : {},
    hash: editor.value ? editorToHash(editor.value, packed.value) : ''
  })
  window.history.replaceState({ ...window.history.state, current: target.fullPath }, '', target.href)
}

let syncTimer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  void openLink(route.hash)
  watch(() => route.hash, openLink)
  watch(() => route.query, (query) => {
    const linked = editorFromQuery(query)
    if (route.path === '/price-check' && linked) editor.value = linked
  })
  watch([editor, league], () => {
    clearTimeout(syncTimer)
    syncTimer = setTimeout(syncAddress, 200)
  })
})
onBeforeUnmount(() => {
  left = true
  clearTimeout(syncTimer)
})

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'

useSeoMeta({
  title: () => t('meta.priceCheckTitle'),
  description: () => t('meta.priceCheckDescription')
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="flex flex-col gap-5 py-6 lg:flex-row lg:items-end lg:justify-between">
        <div class="max-w-2xl space-y-1.5">
          <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
            {{ t('priceCheck.title') }}
          </h1>
          <p class="layout-hint text-sm leading-6 text-muted">
            {{ t('priceCheck.subtitle') }}
          </p>
        </div>
        <div class="w-full lg:w-80">
          <label :class="fieldLabel">{{ t('priceCheck.league') }}</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesQuery.isLoading.value"
            :placeholder="t('priceCheck.selectLeague')"
            searchable
            class="w-full"
          />
        </div>
      </UContainer>
    </section>

    <UContainer class="py-6 lg:py-8">
      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
        <section class="min-w-0 border border-default bg-elevated">
          <ItemEditorForm
            v-model="editor"
            paste-anywhere
          />
        </section>

        <div class="min-w-0 space-y-4 xl:sticky xl:top-24">
          <PriceCheckTradeLink
            :league="league"
            :search="search"
          />
          <PriceCheckKnownPrices
            :league="league"
            :search="search"
            :target-id="typicalTargetId"
          />
        </div>
      </div>
    </UContainer>
  </div>
</template>
