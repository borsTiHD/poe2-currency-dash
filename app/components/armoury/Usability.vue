<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { NeedShortage, SetUnusableItem } from '~/utils/gearAttributes'

/** Whether the character can use the item that is open. Nothing is shown while that is fine or nobody knows. */
defineProps<{
  /** One entry per weapon set it is out with. */
  unusable: SetUnusableItem[]
  /** Missing to put it on again once it is taken off. */
  shortages: NeedShortage[]
}>()

const { t } = useI18n()
const { unusableTitle, shortageText, causeText } = useGearStatTexts()
</script>

<template>
  <div
    v-if="unusable.length || shortages.length"
    class="border-b border-default px-4 py-3 text-sm sm:px-5"
  >
    <div
      v-for="item in unusable"
      :key="item.set"
      class="flex gap-2"
    >
      <UIcon
        name="i-lucide-ban"
        class="mt-0.5 size-4 shrink-0 text-error"
      />
      <p class="min-w-0">
        <strong class="font-semibold text-error">{{ unusableTitle(item) }}</strong>
        {{ shortageText(item.shortages) }}.
        {{ causeText(item) }}
      </p>
    </div>
    <p
      v-if="!unusable.length"
      class="text-muted"
    >
      {{ t('armoury.unusable.again', { missing: shortageText(shortages, 'missing') }) }}
    </p>
  </div>
</template>
