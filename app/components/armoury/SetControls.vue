<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { takeFile } from '~/utils/files'
import { MAX_GEAR_NAME_LENGTH, MAX_GEAR_SETS } from '~/utils/gearStore'

/** Chooses the set of gear and manages the list of them. */
const props = defineProps<{
  sets: Array<{ id: string, name: string, count: number }>
  active: string
  /** No room for another set. */
  full: boolean
  /** The active set has something to show others. */
  shareable: boolean
}>()
const emit = defineEmits<{
  open: [id: string]
  create: [name: string]
  rename: [name: string]
  copy: []
  remove: []
  share: []
  exportSet: []
  exportAll: []
  import: [file: File]
}>()

const { t } = useI18n()
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

const current = computed(() => props.sets.find(set => set.id === props.active))
const options = computed(() => props.sets.map(({ id, name, count }) => ({ value: id, label: t('armoury.sets.option', { name, count }) })))

const naming = ref<'create' | 'rename' | null>(null)
const name = ref('')
const nameOpen = computed({
  get: () => naming.value !== null,
  set: (open) => {
    if (!open) naming.value = null
  }
})
/** Keeps its text while the window closes. */
const nameMode = ref<'create' | 'rename'>('create')
function askName(mode: 'create' | 'rename') {
  name.value = mode === 'rename' ? current.value?.name ?? '' : ''
  nameMode.value = mode
  naming.value = mode
}
function saveName() {
  if (naming.value === 'rename') emit('rename', name.value)
  else emit('create', name.value)
  naming.value = null
}

const confirming = ref(false)
function removeSet() {
  confirming.value = false
  emit('remove')
}

const actions = computed<DropdownMenuItem[][]>(() => [
  [
    { label: t('armoury.sets.create'), icon: 'i-lucide-plus', disabled: props.full, onSelect: () => askName('create') },
    { label: t('armoury.sets.copy'), icon: 'i-lucide-copy', disabled: props.full, onSelect: () => emit('copy') },
    { label: t('armoury.sets.rename'), icon: 'i-lucide-pencil', onSelect: () => askName('rename') },
    { label: t('armoury.sets.delete'), icon: 'i-lucide-trash-2', color: 'error', onSelect: () => {
      confirming.value = true
    } }
  ],
  [
    { label: t('armoury.share.title'), icon: 'i-lucide-share-2', disabled: !props.shareable, onSelect: () => emit('share') },
    { label: t('armoury.sets.exportSet'), icon: 'i-lucide-download', onSelect: () => emit('exportSet') },
    ...(props.sets.length > 1 ? [{ label: t('armoury.sets.exportAll'), icon: 'i-lucide-download', onSelect: () => emit('exportAll') }] : []),
    { label: t('armoury.sets.import'), icon: 'i-lucide-upload', disabled: props.full, onSelect: () => fileInput.value?.click() }
  ]
])

function onFile(event: Event) {
  const file = takeFile(event)
  if (file) emit('import', file)
}
</script>

<template>
  <FilterField
    :label="t('armoury.sets.label')"
    group
  >
    <div class="flex items-center gap-2">
      <USelect
        :model-value="active"
        :items="options"
        value-key="value"
        label-key="label"
        :aria-label="t('armoury.sets.label')"
        class="min-w-0 flex-1"
        @update:model-value="emit('open', $event)"
      />
      <UDropdownMenu
        :items="actions"
        :content="{ align: 'end' }"
      >
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-ellipsis-vertical"
          :aria-label="t('armoury.sets.actions')"
        />
      </UDropdownMenu>
    </div>
    <p
      v-if="full"
      class="text-xs text-muted"
    >
      {{ t('armoury.sets.full', { max: MAX_GEAR_SETS }) }}
    </p>
    <input
      ref="fileInput"
      type="file"
      accept="application/json,.json"
      class="hidden"
      @change="onFile"
    >

    <UModal
      v-model:open="nameOpen"
      :title="t(nameMode === 'rename' ? 'armoury.sets.rename' : 'armoury.sets.create')"
      :description="t('armoury.sets.nameHelp')"
      :ui="{ header: 'shrink-0 py-3' }"
    >
      <template #body>
        <form
          class="flex gap-2"
          @submit.prevent="saveName"
        >
          <UInput
            v-model="name"
            :maxlength="MAX_GEAR_NAME_LENGTH"
            :placeholder="t('armoury.sets.namePlaceholder')"
            :aria-label="t('armoury.sets.name')"
            autofocus
            class="min-w-0 flex-1"
          />
          <UButton type="submit">
            {{ t(nameMode === 'rename' ? 'armoury.sets.saveName' : 'armoury.sets.createNow') }}
          </UButton>
        </form>
      </template>
    </UModal>
    <LayoutConfirmModal
      v-model:open="confirming"
      :title="t('armoury.sets.deleteTitle', { name: current?.name ?? '' })"
      :description="t('armoury.sets.deleteHelp', { count: current?.count ?? 0 }, current?.count ?? 0)"
      :confirm-label="t('armoury.sets.delete')"
      @confirm="removeSet"
    />
  </FilterField>
</template>
