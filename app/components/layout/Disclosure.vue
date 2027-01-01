<script setup lang="ts">
/** Headline that opens what belongs to it. With `summary` it says the most important things while it is closed. */
defineProps<{ title: string, summary?: string, count?: number }>()
const isOpen = defineModel<boolean>('open', { default: false })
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
        <span class="min-w-0">
          {{ title }} <span
            v-if="count !== undefined"
            class="font-normal text-muted"
          >({{ count }})</span>
          <span
            v-if="summary"
            class="block text-xs font-normal text-muted"
          >{{ summary }}</span>
        </span>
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
      class="mt-3"
    >
      <slot />
    </div>
  </section>
</template>
