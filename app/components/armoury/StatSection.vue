<script setup lang="ts">
import type { GearStat, ReadGear } from '~/utils/gearStats'

/** A group of values under a headline that opens it, because a whole character has dozens of modifiers. */
defineProps<{
  title: string
  help: string
  stats: GearStat[]
}>()
defineEmits<{ open: [source: ReadGear] }>()
const isOpen = ref(false)
const id = useId()
</script>

<template>
  <section>
    <h3>
      <button
        type="button"
        class="flex w-full cursor-pointer items-center justify-between gap-3 border border-default bg-default px-3 py-2 text-left text-sm font-medium text-highlighted transition-colors hover:border-accented focus-visible:outline-2 focus-visible:outline-primary"
        :aria-expanded="isOpen"
        :aria-controls="id"
        @click="isOpen = !isOpen"
      >
        <span>{{ title }} <span class="font-normal text-muted">({{ stats.length }})</span></span>
        <UIcon
          name="i-lucide-chevron-down"
          class="size-4 shrink-0 text-muted transition-transform motion-reduce:transition-none"
          :class="isOpen ? 'rotate-180' : ''"
        />
      </button>
    </h3>
    <div
      v-if="isOpen"
      :id="id"
      class="mt-3 space-y-2"
    >
      <p class="text-xs text-muted">
        {{ help }}
      </p>
      <ArmouryStatList
        :stats="stats"
        @open="$emit('open', $event)"
      />
    </div>
  </section>
</template>
