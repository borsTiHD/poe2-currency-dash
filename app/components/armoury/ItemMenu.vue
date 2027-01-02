<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { useGameSearch } from '~/composables/useGameSearch'
import { copyText } from '~/utils/clipboard'
import type { GearSource } from '~/utils/gearStore'
import type { ItemEditorState } from '~/utils/itemEditor'

/** Menu of an entry with its texts for the game; nothing in it changes the entry. */
const props = defineProps<{
  source: GearSource
  /** Search for it, as soon as it is known. */
  search: ItemEditorState | null
}>()

const { t } = useI18n()
const toast = useToast()
const { search: gameSearch, notes, lengthText, copy } = useGameSearch(() => props.search)

async function copyItem() {
  if (props.source.kind !== 'item') return
  const copied = await copyText(props.source.text)
  toast.add(copied
    ? { title: t('armoury.copied'), color: 'success', icon: 'i-lucide-check' }
    : { title: t('item.gameSearch.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
}

const open = ref(false)
const items = computed<DropdownMenuItem[]>(() => [
  ...(props.source.kind === 'item' ? [{ label: t('armoury.copy'), icon: 'i-lucide-clipboard-copy', onSelect: copyItem }] : []),
  ...(gameSearch.value
    ? [{ label: t('armoury.gameSearch'), icon: 'i-lucide-text-search', onSelect: () => {
        open.value = true
      } }]
    : [])
])

const trigger = useTemplateRef<HTMLElement>('trigger')
/** The entry of the menu that opened the window is gone by then. */
function focusMenu(event: Event) {
  event.preventDefault()
  trigger.value?.querySelector('button')?.focus()
}
</script>

<template>
  <div
    v-if="items.length"
    ref="trigger"
    class="flex"
  >
    <UDropdownMenu
      :items="items"
      :content="{ align: 'end' }"
    >
      <UTooltip :text="t('armoury.more')">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-ellipsis"
          :aria-label="t('armoury.more')"
        />
      </UTooltip>
    </UDropdownMenu>
    <UModal
      v-model:open="open"
      :title="t('item.gameSearch.title')"
      :description="t('armoury.gameSearchHelp')"
      :content="{ onCloseAutoFocus: focusMenu }"
      :ui="{ header: 'shrink-0 py-3' }"
    >
      <template #body>
        <ItemGameSearchText
          v-if="gameSearch"
          :text="gameSearch.text"
          :notes="notes"
          class="text-sm leading-6 text-muted"
        >
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <UButton
              icon="i-lucide-copy"
              :disabled="gameSearch.tooLong"
              @click="copy"
            >
              {{ t('item.gameSearch.copy') }}
            </UButton>
            <p
              class="text-xs"
              :class="gameSearch.tooLong ? 'text-warning' : ''"
            >
              {{ lengthText }}
            </p>
          </div>
        </ItemGameSearchText>
      </template>
    </UModal>
  </div>
</template>
