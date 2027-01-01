<script setup lang="ts">
import { useItemEditTexts } from '~/composables/useItemEditTexts'
import type { ItemSource } from '~/utils/gearStore'
import { itemTextChanges, outdatedValues } from '~/utils/itemTextEdit'

/** What was changed by hand on an item, and the way back. */
const props = defineProps<{ source: ItemSource }>()
const emit = defineEmits<{ reset: [] }>()
const { t } = useI18n()
const { outdatedText } = useItemEditTexts()

const changes = computed(() => props.source.original === undefined ? [] : itemTextChanges(props.source.original, props.source.text))
const outdated = computed(() => props.source.original === undefined ? [] : outdatedValues(props.source.original, props.source.text))
</script>

<template>
  <section class="space-y-2 text-sm">
    <h3 class="flex items-center gap-1.5 font-medium text-highlighted">
      <UIcon
        name="i-lucide-pencil"
        class="size-4 shrink-0"
      />
      {{ t('armoury.edit.changes') }}
    </h3>
    <p v-if="source.edited">
      {{ t('armoury.edit.foreign') }}
    </p>
    <ul
      v-if="changes.length"
      class="space-y-1.5"
    >
      <li
        v-for="({ from, to }, i) in changes"
        :key="i"
        class="break-words whitespace-pre-line"
      >
        <span class="block text-xs text-muted">{{ t(`armoury.edit.${from === undefined ? 'isNew' : to === undefined ? 'isGone' : 'isOther'}`) }}</span>
        <del
          v-if="from !== undefined"
          class="block text-muted"
        >{{ from }}</del>
        <ins
          v-if="to !== undefined"
          class="block text-highlighted no-underline"
        >{{ to }}</ins>
      </li>
    </ul>
    <ArmouryHints
      v-if="outdated.length"
      :texts="[outdatedText(outdated)]"
    />
    <UButton
      v-if="source.original !== undefined"
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-lucide-rotate-ccw"
      @click="emit('reset')"
    >
      {{ t('armoury.edit.reset') }}
    </UButton>
  </section>
</template>
