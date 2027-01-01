<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { GearStat, ReadGear } from '~/utils/gearStats'

/** One value of the gear; opens to show what every item contributes. */
const props = defineProps<{ stat: GearStat }>()
defineEmits<{ open: [source: ReadGear] }>()

const { t } = useI18n()
const { labelName, statValue, valueText, sourceName } = useGearStatTexts()
const isOpen = ref(false)
const id = useId()

/** `Feuerresistenz gesamt (Total fire resistance)`: the English wording is there, but steps back. */
const name = computed(() => props.stat.label && labelName(props.stat.label).match(/^(.*?)(?: (\(.*\)))?$/)!.slice(1))
/** A line with its sum says the value already. */
const sentence = computed(() => props.stat.text)
const scope = computed(() => props.stat.label || props.stat.group === 'flask' ? undefined : props.stat.scope)
</script>

<template>
  <li>
    <button
      type="button"
      class="group flex w-full cursor-pointer items-start gap-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary"
      :aria-expanded="isOpen"
      :aria-controls="id"
      @click="isOpen = !isOpen"
    >
      <ItemEditorThemeIcon :theme="stat.theme" />
      <span class="min-w-0 flex-1">
        <span class="break-words whitespace-pre-line">
          <template v-if="name">{{ name[0] }} <span
            v-if="name[1]"
            class="text-xs text-muted"
          >{{ name[1] }}</span></template>
          <template v-else>
            <span
              v-if="sentence && stat.limit"
              class="mr-1 text-xs text-muted"
            >{{ t(`item.card.limits.${stat.limit}`) }}</span>{{ sentence ?? stat.statText }}
          </template>
        </span>
        <span
          v-if="scope"
          class="block text-xs text-muted"
        >{{ t(`armoury.sums.scopes.${scope}`) }}</span>
      </span>
      <span
        v-if="!sentence"
        class="max-w-1/2 shrink-0 text-right font-semibold text-highlighted tabular-nums"
      >{{ statValue(stat) }}</span>
      <UIcon
        name="i-lucide-chevron-down"
        class="mt-0.5 size-4 shrink-0 text-muted transition-transform group-hover:text-highlighted motion-reduce:transition-none"
        :class="isOpen ? 'rotate-180' : ''"
      />
    </button>
    <ul
      v-if="isOpen"
      :id="id"
      class="mb-2 ml-2.5 space-y-1.5 border-l border-accented pl-5 text-xs"
    >
      <li
        v-for="(part, i) in stat.parts"
        :key="i"
        class="flex items-start justify-between gap-3"
      >
        <div class="min-w-0">
          <button
            type="button"
            class="cursor-pointer text-left font-medium break-words text-highlighted underline decoration-dotted underline-offset-2 hover:text-primary"
            @click="$emit('open', part.source)"
          >
            {{ sourceName(part.source) }}
          </button>
          <p class="break-words whitespace-pre-line text-muted">
            {{ part.text ?? t(part.source.search ? 'armoury.sums.fromSearch' : 'armoury.sums.ownValue') }}
          </p>
        </div>
        <span
          v-if="part.values.length || part.limit"
          class="shrink-0 text-right tabular-nums"
        >{{ valueText(stat, part) }}</span>
      </li>
    </ul>
  </li>
</template>
