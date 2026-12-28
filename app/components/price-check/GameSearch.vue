<script setup lang="ts">
import { copyText } from '~/utils/clipboard'
import { buildGameSearch, GAME_SEARCH_MAX_LENGTH } from '~/utils/gameSearch'
import type { ItemEditorRow, ItemEditorState } from '~/utils/itemEditor'

const props = defineProps<{ state: ItemEditorState }>()
const { t } = useI18n()
const toast = useToast()

const { data: list, load } = useTradeStats()
onMounted(load)

const search = computed(() => list.value ? buildGameSearch(props.state, list.value.stats) : null)
const nameOf = (row: ItemEditorRow) => row.label ? t(`itemEditor.filters.${row.label}`) : row.text ?? ''
const notes = computed(() => {
  if (!search.value) return []
  const { deviations, needsAll, rounded } = search.value
  return [
    ...deviations.map(({ kind, rows }) => ({ id: kind, text: t(`priceCheck.game.deviations.${kind}`), names: rows.map(nameOf) })),
    ...(needsAll ? [{ id: 'needsAll', text: t('priceCheck.game.needsAll'), names: [] }] : []),
    ...(rounded ? [{ id: 'rounded', text: t('priceCheck.game.rounded'), names: [] }] : [])
  ]
})

async function copy() {
  if (!search.value) return
  const copied = await copyText(search.value.text)
  toast.add(copied
    ? { title: t('priceCheck.game.copied'), description: t('priceCheck.game.copiedHelp'), color: 'success', icon: 'i-lucide-check' }
    : { title: t('priceCheck.game.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
}
</script>

<template>
  <div v-if="search?.text">
    <div class="flex gap-2">
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-copy"
        class="min-w-0 flex-1 justify-center"
        :disabled="search.tooLong"
        @click="copy"
      >
        {{ t('priceCheck.game.copy') }}
      </UButton>
      <!-- Opened by a click, hover cards do not open on touch screens. -->
      <UPopover :content="{ side: 'bottom', align: 'end', collisionPadding: 12 }">
        <UButton
          :color="notes.length ? 'warning' : 'neutral'"
          :variant="notes.length ? 'subtle' : 'outline'"
          :icon="notes.length ? 'i-lucide-triangle-alert' : 'i-lucide-info'"
          class="shrink-0"
          :aria-label="notes.length ? t('priceCheck.game.openNotes') : t('priceCheck.game.open')"
        />
        <template #content>
          <div class="max-h-(--reka-popover-content-available-height) w-96 max-w-[calc(100vw-1.5rem)] space-y-3 overflow-y-auto p-4 text-xs leading-5 text-muted">
            <h3 class="text-sm font-medium text-highlighted">
              {{ t('priceCheck.game.title') }}
            </h3>
            <p>{{ t('priceCheck.game.help') }}</p>
            <p class="border border-default bg-default p-2 font-mono text-[11px] break-all text-default select-all">
              {{ search.text }}
            </p>
            <template v-if="notes.length">
              <h4 class="font-medium text-highlighted">
                {{ t('priceCheck.game.notes') }}
              </h4>
              <ul class="space-y-2">
                <li
                  v-for="note in notes"
                  :key="note.id"
                >
                  {{ note.text }}
                  <span
                    v-if="note.names.length"
                    class="block break-words text-default"
                  >{{ note.names.join(' · ') }}</span>
                </li>
              </ul>
            </template>
            <p>{{ t('priceCheck.game.market') }}</p>
          </div>
        </template>
      </UPopover>
    </div>
    <p
      class="mt-1.5 text-xs"
      :class="search.tooLong ? 'text-warning' : 'text-dimmed'"
    >
      {{ t(search.tooLong ? 'priceCheck.game.tooLong' : 'priceCheck.game.length', { length: search.text.length, max: GAME_SEARCH_MAX_LENGTH }) }}
    </p>
  </div>
</template>
