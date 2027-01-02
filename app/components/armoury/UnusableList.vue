<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { SetUnusableItem } from '~/utils/gearAttributes'
import type { ReadGear } from '~/utils/gearStats'

/** Items the character cannot use, each with its reason. */
const props = defineProps<{ items: SetUnusableItem[] }>()
defineEmits<{ open: [source: ReadGear] }>()

const { t } = useI18n()
const { shortageText, causeText, sourceName, withSet } = useGearStatTexts()
/** An item can be out with more than one weapon set. */
const count = computed(() => new Set(props.items.map(({ source }) => source.id)).size)
</script>

<template>
  <div class="flex gap-2 text-sm">
    <UIcon
      name="i-lucide-ban"
      class="mt-0.5 size-4 shrink-0 text-error"
    />
    <div class="min-w-0 space-y-1">
      <p class="font-semibold text-error">
        {{ t('armoury.unusable.count', { count }, count) }}
      </p>
      <ul class="space-y-1">
        <li
          v-for="item in items"
          :key="`${item.set}.${item.source.id}`"
        >
          <button
            type="button"
            class="cursor-pointer text-left break-words underline decoration-dotted underline-offset-2 hover:text-primary"
            @click="$emit('open', item.source)"
          >
            {{ sourceName(item.source) }}
          </button>{{ withSet(item) }}: {{ shortageText(item.shortages) }}.
          {{ causeText(item) }}
        </li>
      </ul>
      <slot />
    </div>
  </div>
</template>
