<script setup lang="ts">
import { useLeftOutTexts } from '~/composables/useLeftOutTexts'
import type { TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** What a GGG Trade link asks for and the editor cannot. */
defineProps<{ parts: TradeLinkLeftOut }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const textsOf = useLeftOutTexts()
</script>

<template>
  <UAlert
    color="warning"
    variant="subtle"
    icon="i-lucide-triangle-alert"
    :title="t('itemEditor.tradeLink.title')"
    close
    @update:open="$emit('close')"
  >
    <template #description>
      <ul class="space-y-1 break-words">
        <li
          v-for="line in textsOf(parts)"
          :key="line"
        >
          {{ line }}
        </li>
      </ul>
    </template>
  </UAlert>
</template>
