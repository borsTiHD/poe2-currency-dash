<script setup lang="ts">
import { MAX_TRADE_STATS } from '~~/shared/utils/tradeQuery'
import { useItemImport } from '~/composables/useItemImport'
import { useModTiers } from '~/composables/useModTiers'
import { useTradeStats } from '~/composables/useTradeStats'
import { ITEM_CLASS_OPTIONS } from '~/utils/itemClasses'
import {
  addRow,
  EDITOR_RARITIES,
  editorFromItem,
  editorTitle,
  effectiveMinMatches,
  emptyEditor,
  isActiveRow,
  isStatRow,
  LABEL_ROWS,
  labelRow,
  LOOSENESS_MAX,
  LOOSENESS_MIN,
  LOOSENESS_STEP,
  mergeResistances,
  removeRow,
  rowAction,
  splitResistances,
  statRow,
  type EditorRowGroup,
  type ItemEditorRow,
  type ItemEditorState
} from '~/utils/itemEditor'
import { MAX_ITEM_TEXT_LENGTH } from '~/utils/itemText'
import { rowLadders, tierClassOf } from '~/utils/modTiers'

/**
 * Editor for the search of an item: paste one or start by hand, then change modifiers and values.
 * Knows nothing about the page around it; `null` = nothing entered yet.
 */
const props = defineProps<{
  /** Take an item that is pasted anywhere on the page, except while typing in another field. */
  pasteAnywhere?: boolean
  /** What a search by hand starts with, nothing by default. */
  blank?: ItemEditorState
  /** The page shows the item card next to the editor from `xl` up. */
  cardOnPage?: boolean
  /** The search belongs to something the page shows, so it can be changed but not exchanged for another one. */
  locked?: boolean
}>()
const state = defineModel<ItemEditorState | null>({ required: true })
/** Keys of the rows that are pointed at, here or in the item card. */
const marked = defineModel<string[]>('marked', { default: () => [] })

const { t } = useI18n()
const toast = useToast()
const id = useId()
const { data: stats } = useTradeStats()
const { data: tiers, load: loadTiers } = useModTiers()
const tierClass = computed(() => state.value ? tierClassOf(state.value) : undefined)
onMounted(() => watch(tierClass, value => value && void loadTiers(), { immediate: true }))

const { text, problem, leftOut, reading, failed: statsFailed, read, reset: resetImport } = useItemImport()
/** To explain how the item was read and for the preview. */
const pasted = usePastedItem(() => state.value)

async function take(source: string) {
  const result = await read(source)
  if (result.ok) {
    const { found } = result
    state.value = found.kind === 'item' ? editorFromItem(found.item, found.mods, found.source) : found.state
  } else if (state.value && result.problem) {
    // An item that is already open stays, whatever else was in the clipboard.
    toast.add({ title: t(`itemEditor.problems.${result.problem}`), color: 'warning', icon: 'i-lucide-triangle-alert' })
    problem.value = null
  }
}

useDocumentPaste({ text: take, enabled: () => props.pasteAnywhere })

function reset() {
  resetImport()
  state.value = null
}

/** Everything that can still be added, and whether there is room for another mod. */
const shownRows = computed(() => state.value?.rows.filter(row => !row.hidden) ?? [])
const unusedLabels = computed(() => {
  const used = new Set(shownRows.value.map(row => row.key))
  return LABEL_ROWS.filter(({ group, label }) => !used.has(`${group}.${label}`))
})
const isFull = computed(() => shownRows.value.filter(isStatRow).length >= MAX_TRADE_STATS)
function add(rowFor: (rows: ItemEditorRow[]) => ItemEditorRow) {
  if (state.value) state.value = addRow(state.value, rowFor(state.value.rows))
}

function patch(changes: Partial<ItemEditorState>) {
  if (state.value) state.value = { ...state.value, ...changes }
}

function setRow(next: ItemEditorRow) {
  if (state.value) patch({ rows: state.value.rows.map(row => row.key === next.key ? next : row) })
}

function runAction(action: 'split' | 'merge') {
  if (state.value) state.value = action === 'split' ? splitResistances(state.value) : mergeResistances(state.value)
}

const GROUPS: EditorRowGroup[] = ['property', 'total', 'mod', 'item']
const groups = computed(() => GROUPS
  .map(group => ({
    id: group,
    rows: (state.value?.rows.filter(row => row.group === group && !row.hidden) ?? [])
      .map(row => ({ row, action: rowAction(state.value!, row), ladders: rowLadders(row, tierClass.value, tiers.value) }))
  }))
  .filter(group => group.rows.length > 0))

/** The select has no empty value. */
const ANY_CLASS = 'any'
const classOptions = computed(() => [{ label: t('itemEditor.anyClass'), value: ANY_CLASS }, ...ITEM_CLASS_OPTIONS])
const rarityOptions = computed(() => EDITOR_RARITIES.map(value => ({ label: t(`tradeSearch.rarities.${value}`), value })))
const corruptedOptions = computed(() => (['any', 'no', 'yes'] as const).map(value => ({ label: t(`itemEditor.corrupted.${value}`), value })))
/** Name of the pasted item; the random name of a rare one is only searched when wanted. */
const offeredName = computed(() => state.value && !state.value.name ? state.value.item?.name : undefined)
/** Base type of the pasted item, offered while the search covers the whole class. */
const offeredBase = computed(() => state.value && !state.value.baseType ? state.value.item?.baseType : undefined)

const statCount = computed(() => state.value?.rows.filter(row => isActiveRow(row) && isStatRow(row)).length ?? 0)
const matchOptions = computed(() => [
  { label: t('itemEditor.matchAll'), value: 0 },
  ...Array.from({ length: Math.max(0, statCount.value - 1) }, (_, i) => statCount.value - 1 - i)
    .map(count => ({ label: t('itemEditor.matchSome', { count, total: statCount.value }), value: count }))
])

const title = computed(() => state.value ? editorTitle(state.value) || t('itemEditor.byHand') : '')
const subtitle = computed(() => {
  const item = state.value?.item
  if (!item) return ''
  return [item.name ? item.baseType : undefined, item.itemClass, item.rarity === 'other' ? undefined : t(`tradeSearch.rarities.${item.rarity}`)]
    .filter(Boolean).join(' · ')
})
</script>

<template>
  <div>
    <div
      v-if="!state"
      class="space-y-3 p-4 sm:p-5"
    >
      <label
        :for="`${id}-item`"
        class="block text-sm font-medium text-highlighted"
      >{{ t('itemEditor.pasteLabel') }}</label>
      <UTextarea
        :id="`${id}-item`"
        v-model="text"
        :rows="8"
        :maxlength="MAX_ITEM_TEXT_LENGTH"
        :placeholder="t('itemEditor.pastePlaceholder')"
        :spellcheck="false"
        :aria-describedby="problem ? `${id}-problem` : undefined"
        class="w-full font-mono text-xs"
        @update:model-value="take(String($event ?? ''))"
      />
      <UAlert
        v-if="problem"
        :id="`${id}-problem`"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :description="t(`itemEditor.problems.${problem}`)"
      />
      <template v-else-if="statsFailed && text">
        <UAlert
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="t('itemEditor.statsFailed')"
        />
        <UButton
          color="neutral"
          variant="outline"
          size="xs"
          @click="take(text)"
        >
          {{ t('itemEditor.retry') }}
        </UButton>
      </template>
      <p
        v-else-if="reading"
        class="text-sm text-muted"
      >
        {{ t('common.loading') }}
      </p>
      <p class="layout-hint text-xs leading-5 text-muted">
        {{ t('itemEditor.pasteHelp') }} {{ t('itemEditor.linkHelp') }}
      </p>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-default pt-4">
        <UButton
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-sliders-horizontal"
          @click="state = blank ?? emptyEditor()"
        >
          {{ t('itemEditor.startByHand') }}
        </UButton>
        <p class="layout-hint min-w-0 flex-1 basis-56 text-xs leading-5 text-muted">
          {{ t('itemEditor.startByHandHelp') }}
        </p>
      </div>
    </div>

    <template v-else>
      <div class="flex flex-wrap items-start justify-between gap-3 border-b border-default p-4 sm:px-5">
        <div class="flex min-w-0 flex-1 basis-60 items-center gap-3">
          <ItemEditorPreview
            :state="state"
            :pasted="pasted ?? undefined"
            :card-on-page="cardOnPage"
          />
          <div class="min-w-0">
            <h3 class="font-condensed text-lg font-semibold tracking-wide break-words text-highlighted">
              {{ title }}
            </h3>
            <p
              v-if="subtitle"
              class="text-xs text-muted"
            >
              {{ subtitle }}
            </p>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-1 sm:gap-2">
          <ItemEditorGlossary />
          <ItemEditorModDetails
            v-if="pasted && stats"
            :item="pasted.item"
            :mods="pasted.mods"
            :index="stats.index"
            :source="pasted.source"
            :list-date="stats.updatedAt"
          />
          <UButton
            v-if="!locked"
            color="neutral"
            variant="outline"
            size="xs"
            icon="i-lucide-clipboard-paste"
            @click="reset"
          >
            {{ t('itemEditor.other') }}
          </UButton>
        </div>
      </div>

      <ItemEditorLeftOut
        v-if="leftOut"
        :parts="leftOut"
        class="rounded-none"
        @close="leftOut = null"
      />

      <div class="grid grid-cols-1 gap-4 border-b border-default p-4 sm:grid-cols-2 sm:p-5">
        <UFormField :label="t('itemEditor.itemClass')">
          <USelectMenu
            :model-value="state.category || ANY_CLASS"
            :items="classOptions"
            value-key="value"
            label-key="label"
            :disabled="Boolean(state.baseType)"
            class="w-full"
            @update:model-value="patch({ category: $event === ANY_CLASS ? '' : $event })"
          />
        </UFormField>
        <UFormField :label="t('tradeSearch.baseType')">
          <UInput
            :model-value="state.baseType"
            :placeholder="t('tradeSearch.baseTypePlaceholder')"
            :maxlength="100"
            class="w-full"
            @update:model-value="patch({ baseType: String($event ?? '') })"
          />
          <UButton
            v-if="offeredBase"
            color="primary"
            variant="link"
            size="xs"
            class="mt-1 px-0"
            @click="patch({ baseType: offeredBase })"
          >
            {{ t('itemEditor.useBase', { name: offeredBase }) }}
          </UButton>
        </UFormField>
        <UFormField :label="t('tradeSearch.rarity')">
          <USelect
            :model-value="state.rarity"
            :items="rarityOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            @update:model-value="patch({ rarity: $event })"
          />
        </UFormField>
        <UFormField :label="t('tradeSearch.itemName')">
          <UInput
            :model-value="state.name"
            :placeholder="t('tradeSearch.itemNamePlaceholder')"
            :maxlength="100"
            class="w-full"
            @update:model-value="patch({ name: String($event ?? '') })"
          />
          <UButton
            v-if="offeredName"
            color="primary"
            variant="link"
            size="xs"
            class="mt-1 px-0"
            @click="patch({ name: offeredName })"
          >
            {{ t('itemEditor.useBase', { name: offeredName }) }}
          </UButton>
          <p class="layout-hint mt-1 text-xs text-muted">
            {{ t(state.rarity === 'unique' ? 'itemEditor.nameHelpUnique' : 'itemEditor.nameHelp') }}
          </p>
        </UFormField>
        <UFormField :label="t('itemEditor.corruptedLabel')">
          <USelect
            :model-value="state.corrupted"
            :items="corruptedOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            @update:model-value="patch({ corrupted: $event })"
          />
        </UFormField>
        <UFormField
          v-if="statCount > 1"
          :label="t('itemEditor.match')"
        >
          <USelect
            :model-value="effectiveMinMatches(state)"
            :items="matchOptions"
            value-key="value"
            label-key="label"
            class="w-full"
            @update:model-value="patch({ minMatches: Number($event) })"
          />
        </UFormField>
        <div
          v-if="state.rows.length"
          class="space-y-2 sm:col-span-2"
        >
          <div class="flex items-baseline justify-between gap-2 text-sm">
            <span
              :id="`${id}-looseness`"
              class="font-medium text-highlighted"
            >{{ t('itemEditor.looseness') }}</span>
            <span class="font-mono tabular-nums text-highlighted">{{ state.looseness }} %</span>
          </div>
          <USlider
            :model-value="state.looseness"
            :min="LOOSENESS_MIN"
            :max="LOOSENESS_MAX"
            :step="LOOSENESS_STEP"
            :aria-labelledby="`${id}-looseness`"
            @update:model-value="patch({ looseness: Number($event) })"
          />
          <p class="layout-hint text-xs text-muted">
            {{ t('itemEditor.loosenessHelp') }}
          </p>
        </div>
      </div>

      <p
        v-if="!state.rows.length"
        class="px-4 pt-4 text-sm text-muted sm:px-5"
      >
        {{ t('itemEditor.empty') }}
      </p>
      <fieldset
        v-for="group in groups"
        :key="group.id"
        class="border-b border-default px-4 py-3 sm:px-5"
      >
        <legend class="sr-only">
          {{ t(`itemEditor.groups.${group.id}`) }}
        </legend>
        <p
          aria-hidden="true"
          class="mb-1 font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase"
        >
          {{ t(`itemEditor.groups.${group.id}`) }}
        </p>
        <ul>
          <ItemEditorFilterRow
            v-for="{ row, action, ladders } in group.rows"
            :key="row.key"
            :model-value="row"
            :looseness="state.looseness"
            :action="action"
            :ladders="ladders"
            :marked="marked.includes(row.key)"
            @update:model-value="setRow($event)"
            @remove="state = removeRow(state, row.key)"
            @action="runAction"
            @point="marked = $event ? [row.key] : []"
          />
        </ul>
      </fieldset>

      <div class="space-y-3 p-4 sm:p-5">
        <ItemEditorModPicker
          :labels="unusedLabels"
          :blocked="isFull ? t('itemEditor.limitReached', { count: MAX_TRADE_STATS }) : undefined"
          :title="t('itemEditor.add')"
          :item-class="tierClass"
          :tiers="tiers"
          @pick-label="({ group, label }) => add(() => labelRow(group, label))"
          @pick-stat="stat => add(rows => statRow(stat, rows))"
        />
        <p
          v-if="state.unmatched.length"
          class="text-xs leading-5 break-words text-muted"
        >
          {{ t('itemEditor.unmatched', { mods: state.unmatched.join(' · ') }) }}
        </p>
      </div>
    </template>
  </div>
</template>
