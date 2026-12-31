<script setup lang="ts">
import { useDashboardSettings } from '~/composables/useDashboardSettings'
import type { ItemEditorState } from '~/utils/itemEditor'
import { editorFromQuery, isEditorHash } from '~/utils/itemEditorLink'
import { priceCheckSearch } from '~/utils/priceCheck'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const queryLeague = computed(() => typeof route.query.league === 'string' ? route.query.league.trim() : '')
const { league, settingsLoaded, typicalTargetId } = useDashboardSettings({ leagueOverride: queryLeague.value })
const { leaguesQuery, leagueOptions } = useLeagueSelection(league, () => settingsLoaded.value && !queryLeague.value)

watch([settingsLoaded, queryLeague], ([loaded, linked]) => {
  if (loaded && linked) league.value = linked
}, { immediate: true })

const editor = ref<ItemEditorState | null>(editorFromQuery(route.query))
const search = computed(() => priceCheckSearch(editor.value))
/** Links the rows of the editor with the lines of the card. */
const marked = ref<string[]>([])
const pasted = usePastedItem(() => editor.value)
const { editorLink, openEditorLink } = useEditorLink()
const { isAdmin } = useAuthSession()

/** Opens the search of a link. The part behind `#` never reaches the server, so this only happens in the browser. */
let opening = false
async function openLink(hash: string) {
  if (!isEditorHash(hash)) return
  opening = true
  const state = await openEditorLink(hash)
  if (route.hash !== hash) return
  opening = false
  editor.value = state
}

/**
 * Keeps the search in the address, so it can be shared and survives a reload. Written past the router, which would
 * look for an element of that name to scroll to; `current` keeps the address when it writes the entry itself.
 */
let left = false
async function syncAddress() {
  const hash = await editorLink(() => editor.value)
  if (opening || left) return
  const target = router.resolve({
    path: route.path,
    query: editor.value && league.value ? { league: league.value } : {},
    hash
  })
  window.history.replaceState({ ...window.history.state, current: target.fullPath }, '', target.href)
}

/** Opens the form for a new tracked item with this search. */
async function trackItem() {
  await navigateTo({ path: '/admin', hash: await editorLink(() => editor.value) })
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

useSeoMeta({
  title: () => t('meta.priceCheckTitle'),
  description: () => t('meta.priceCheckDescription')
})
</script>

<template>
  <div>
    <LayoutPageHeader
      :title="t('priceCheck.title')"
      :subtitle="t('priceCheck.subtitle')"
      content-class="flex flex-col gap-5 py-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <FilterLeague
        v-model="league"
        class="w-full lg:w-80"
        :options="leagueOptions"
        :loading="leaguesQuery.isLoading.value"
      />
    </LayoutPageHeader>

    <UContainer class="py-6 lg:py-8">
      <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start">
        <section class="min-w-0 border border-default bg-elevated">
          <ItemEditorForm
            v-model="editor"
            v-model:marked="marked"
            paste-anywhere
            card-on-page
          />
        </section>

        <div class="flex min-w-0 flex-col gap-4 xl:sticky xl:top-24 xl:max-h-[calc(100dvh-7rem)]">
          <PriceCheckTradeLink
            class="shrink-0"
            :league="league"
            :search="search"
          >
            <PriceCheckGameSearch
              v-if="editor && search"
              :state="editor"
            />
            <UButton
              v-if="isAdmin && search"
              color="neutral"
              variant="outline"
              icon="i-lucide-crosshair"
              class="w-full justify-center"
              @click="trackItem"
            >
              {{ t('priceCheck.track') }}
            </UButton>
          </PriceCheckTradeLink>
          <PriceCheckKnownPrices
            class="shrink-0"
            :league="league"
            :search="search"
            :target-id="typicalTargetId"
          />
          <!-- Only where it fits next to the editor; below, the picture in the editor opens it. -->
          <section
            v-if="editor"
            class="hidden min-h-72 flex-col xl:flex"
            :aria-label="t('itemEditor.preview.title')"
          >
            <ItemEditorPreviewCard
              v-model:marked="marked"
              :state="editor"
              :pasted="pasted ?? undefined"
              on-page
              class="min-h-0"
            />
          </section>
        </div>
      </div>
    </UContainer>
  </div>
</template>
