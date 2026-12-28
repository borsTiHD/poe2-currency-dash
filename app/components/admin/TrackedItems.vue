<script setup lang="ts">
import type { TrackedItemProfile } from '~~/shared/types/poe'
import { formatSnapshotIntervalLabel, NO_TRADE_LISTINGS_ERROR } from '~~/shared/types/constants'
import type { AdminSaveResult } from '~/composables/useAdminChange'
import type { ItemEditorState } from '~/utils/itemEditor'
import { itemClassOf } from '~/utils/itemClasses'
import { isEditorHash } from '~/utils/itemEditorLink'
import { currencyDetailLink } from '~/utils/routes'
import { countTrackedFilters, trackedItemToEditor } from '~/utils/trackedItemForm'
import { trackedItemLabel } from '~~/shared/utils/trackedItems'

const props = defineProps<{
  items: ReturnType<typeof useAdminTrackedItems>
}>()

const { t } = useI18n()
const toast = useToast()
const { formatTime } = useLocalDateTime()
const clock = (time: number) => formatTime(time, { hour: '2-digit', minute: '2-digit' })

const state = computed(() => props.items.data.value)
const saving = computed(() => props.items.saving.value)
const editable = computed(() => state.value?.status === 'ok')
const activeCount = computed(() => state.value?.items.filter(item => item.enabled).length ?? 0)

const formOpen = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const formSource = ref<TrackedItemProfile>()
const formDraft = shallowRef<ItemEditorState>()
/** New form state for every opening. */
const formKey = ref(0)

function openForm(mode: 'create' | 'edit', source?: TrackedItemProfile, draft?: ItemEditorState) {
  formDraft.value = draft
  formMode.value = mode
  formSource.value = source
  formKey.value++
  formOpen.value = true
}

/** The price check hands its search over like in its own links, behind `#`. */
const route = useRoute()
const router = useRouter()
const { openEditorLink } = useEditorLink()
onMounted(async () => {
  if (!isEditorHash(route.hash)) return
  const draft = await openEditorLink(route.hash)
  await router.replace({ query: route.query, hash: '' })
  if (draft && editable.value) openForm('create', undefined, draft)
})

const previews = computed(() => new Map(state.value?.items.map(item => [item.id, trackedItemToEditor(item, null)])))

function duplicate(item: TrackedItemProfile) {
  openForm('create', { ...item, id: '', label: item.label ? t('admin.items.copyLabel', { name: item.label }) : undefined })
}

function save(item: TrackedItemProfile): Promise<AdminSaveResult> {
  return formMode.value === 'create' ? props.items.create(item) : props.items.update(item)
}

function onSaved(item: TrackedItemProfile) {
  formOpen.value = false
  toast.add({ title: t('admin.items.saved', { name: trackedItemLabel(item) }), color: 'success', icon: 'i-lucide-check' })
}

function reportFailure(result: AdminSaveResult) {
  if (result.ok || result.failure === 'login') return
  const description = result.errors.enabled === 'limit'
    ? t('admin.items.errors.limit', { max: state.value?.maxActive ?? 0 })
    : t(result.failure === 'validation' ? 'admin.failures.failed' : `admin.failures.${result.failure}`)
  toast.add({ title: t('admin.notSaved'), description, color: 'error', icon: 'i-lucide-circle-alert' })
}

const switching = ref<string | null>(null)
async function setEnabled(item: TrackedItemProfile, enabled: boolean) {
  switching.value = item.id
  reportFailure(await props.items.setEnabled(item.id, enabled))
  switching.value = null
}

const deleteOpen = ref(false)
const deleteTarget = ref<TrackedItemProfile>()

function askDelete(item: TrackedItemProfile) {
  deleteTarget.value = item
  deleteOpen.value = true
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target) return
  const result = await props.items.remove(target.id)
  deleteOpen.value = false
  if (result.ok) toast.add({ title: t('admin.items.deleted', { name: trackedItemLabel(target) }), color: 'success', icon: 'i-lucide-trash-2' })
  else reportFailure(result)
}

/** What is going on with the price; nothing for items that are off or have one. */
function priceState(item: TrackedItemProfile): { text: string, icon: string, tone: string } | null {
  if (!state.value?.tradeEnabled || !item.enabled) return null
  if (state.value.refreshing.includes(item.id)) {
    return { text: t('admin.items.price.fetching'), icon: 'i-lucide-loader-circle', tone: 'text-muted' }
  }
  const retry = state.value.retries.find(entry => entry.id === item.id)
  if (retry) {
    const time = clock(retry.nextRetryAt)
    return {
      text: retry.error === NO_TRADE_LISTINGS_ERROR
        ? t('admin.items.price.noListings', { league: retry.league, time })
        : t('admin.items.price.failed', { league: retry.league, error: retry.error, time }),
      icon: 'i-lucide-triangle-alert',
      tone: 'text-warning'
    }
  }
  if (state.value.idsWithHistory.includes(item.id)) return null
  return { text: t('admin.items.price.none'), icon: 'i-lucide-clock', tone: 'text-muted' }
}

function badges(item: TrackedItemProfile): string[] {
  const parts = [t(`tradeSearch.rarities.${item.rarity ?? 'normal'}`)]
  if (item.category && !item.baseType) parts.push(itemClassOf(item.category) ?? item.category)
  if (countTrackedFilters(item)) parts.push(t('serverInfo.trackedFilters', { count: countTrackedFilters(item) }))
  if (item.minItemLevel) parts.push(t('serverInfo.trackedLevel', { value: item.minItemLevel }))
  if (item.maxItemLevel !== undefined) parts.push(t('admin.items.maxLevelBadge', { value: item.maxItemLevel }))
  if (item.minQuality) parts.push(t('serverInfo.trackedQuality', { value: item.minQuality }))
  if (item.corrupted !== undefined) parts.push(t(item.corrupted ? 'serverInfo.trackedCorrupted' : 'admin.items.notCorrupted'))
  if (item.instantBuyout === false) parts.push(t(item.onlineOnly === false ? 'admin.items.anyListing' : 'admin.items.onlineListing'))
  return parts
}
</script>

<template>
  <section
    v-if="state"
    class="border border-default bg-elevated"
  >
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-default px-4 py-3 sm:px-5">
      <div class="min-w-0 space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('admin.items.title') }}
        </h2>
        <p class="text-xs text-muted tabular-nums">
          {{ t('admin.items.active', { count: activeCount, max: state.maxActive }) }}
        </p>
      </div>
      <UButton
        icon="i-lucide-plus"
        size="sm"
        :disabled="!editable"
        @click="openForm('create')"
      >
        {{ t('admin.items.add') }}
      </UButton>
    </header>

    <div class="space-y-4 p-4 sm:p-5">
      <UAlert
        v-if="state.status !== 'ok'"
        color="warning"
        variant="subtle"
        icon="i-lucide-lock"
        :title="t(`admin.fileStatus.${state.status}.title`)"
        :description="t(`admin.fileStatus.${state.status}.description`)"
      />
      <UAlert
        v-if="!state.tradeEnabled"
        color="warning"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('serverInfo.trackedDisabled')"
      />
      <p
        v-else-if="state.nextRunAt"
        class="text-xs leading-5 text-muted"
      >
        {{ t('admin.items.nextRun', { interval: formatSnapshotIntervalLabel(state.intervalMinutes), time: clock(state.nextRunAt) }) }}
      </p>

      <p
        v-if="!state.items.length && (state.status === 'ok' || state.status === 'readOnly')"
        class="border border-dashed border-accented px-4 py-8 text-center text-sm text-muted"
      >
        {{ t('admin.items.empty') }}
      </p>
      <ul
        v-else-if="state.items.length"
        class="divide-y divide-default border border-default bg-default"
      >
        <li
          v-for="item in state.items"
          :key="item.id"
          class="flex flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:flex-nowrap"
        >
          <USwitch
            :model-value="item.enabled"
            :disabled="!editable || saving"
            :loading="switching === item.id"
            :aria-label="t('admin.items.toggle', { name: trackedItemLabel(item) })"
            :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
            @update:model-value="setEnabled(item, $event)"
          />
          <ItemEditorPreview :state="previews.get(item.id)!" />
          <div class="min-w-0 flex-1 basis-40 space-y-1.5">
            <p
              class="text-sm font-medium wrap-anywhere"
              :class="item.enabled ? 'text-highlighted' : 'text-muted'"
            >
              {{ trackedItemLabel(item) }}
            </p>
            <p class="font-mono text-[11px] text-dimmed wrap-anywhere">
              {{ item.id }}
            </p>
            <div class="flex flex-wrap gap-1.5">
              <UBadge
                v-for="badge in badges(item)"
                :key="badge"
                color="neutral"
                variant="subtle"
                size="sm"
              >
                {{ badge }}
              </UBadge>
            </div>
            <p
              v-if="priceState(item)"
              role="status"
              class="flex items-start gap-1.5 text-xs leading-5 wrap-anywhere"
              :class="priceState(item)?.tone"
            >
              <UIcon
                :name="priceState(item)!.icon"
                class="mt-0.5 size-4 shrink-0"
                :class="{ 'animate-spin': state.refreshing.includes(item.id) }"
              />
              {{ priceState(item)?.text }}
            </p>
          </div>
          <div class="flex w-full justify-end gap-1 sm:w-auto">
            <UButton
              v-if="item.enabled && state.idsWithHistory.includes(item.id)"
              :to="currencyDetailLink(item.id, { type: 'TrackedItems' })"
              color="neutral"
              variant="ghost"
              icon="i-lucide-chart-candlestick"
              :aria-label="t('admin.items.history', { name: trackedItemLabel(item) })"
              :title="t('serverInfo.trackedViewHistory')"
            />
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-pencil"
              :disabled="!editable || saving"
              :aria-label="t('admin.items.editNamed', { name: trackedItemLabel(item) })"
              :title="t('admin.items.edit')"
              @click="openForm('edit', item)"
            />
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-lucide-copy"
              :disabled="!editable || saving"
              :aria-label="t('admin.items.duplicateNamed', { name: trackedItemLabel(item) })"
              :title="t('admin.items.duplicate')"
              @click="duplicate(item)"
            />
            <UButton
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :disabled="!editable || saving"
              :aria-label="t('admin.items.deleteNamed', { name: trackedItemLabel(item) })"
              :title="t('admin.items.delete')"
              @click="askDelete(item)"
            />
          </div>
        </li>
      </ul>

      <AdminFileOnlyEntries
        :entries="state.fileOnly"
        reasons="admin.items.fileOnlyReasons"
      />

      <p class="text-xs text-muted">
        {{ t('serverInfo.trackedConfig') }}:
        <span class="font-mono text-dimmed break-all">{{ state.configPath }}</span>
      </p>
    </div>

    <UModal
      v-model:open="formOpen"
      :title="t(formMode === 'create' ? 'admin.items.add' : 'admin.items.edit')"
      :description="t('admin.items.formDescription')"
      :dismissible="false"
      :ui="{ content: 'sm:max-w-3xl', header: 'shrink-0 py-3' }"
    >
      <template #body>
        <AdminTrackedItemForm
          :key="formKey"
          :state="state"
          :mode="formMode"
          :source="formSource"
          :draft="formDraft"
          :saving="saving"
          :save="save"
          @saved="onSaved"
          @cancel="formOpen = false"
        />
      </template>
    </UModal>

    <AdminConfirmModal
      v-model:open="deleteOpen"
      :title="t('admin.items.deleteTitle', { name: deleteTarget ? trackedItemLabel(deleteTarget) : '' })"
      :description="t('admin.items.deleteDescription')"
      :confirm-label="t('admin.items.delete')"
      :loading="saving"
      @confirm="confirmDelete"
    />
  </section>
</template>
