<script setup lang="ts">
/** Framed area of a page. With `title` or the slot `header` it gets a head above a line. */
defineProps<{
  title?: string
  subtitle?: string
  /** The subtitle disappears when explanatory texts are hidden. */
  hintSubtitle?: boolean
  /** Brass top edge, for panels that present the reading of an item. */
  accent?: boolean
  /** Keeps the head at 16px side padding on every screen, for content that does the same. */
  narrowHeader?: boolean
  /** Layout of the head. */
  headerClass?: string
}>()
</script>

<template>
  <section
    class="min-w-0 border border-default bg-elevated"
    :class="accent ? 'border-t-2 border-t-primary' : ''"
  >
    <header
      v-if="title || $slots.header"
      class="border-b border-default px-4 py-3"
      :class="[narrowHeader ? '' : 'sm:px-5', headerClass ?? 'flex flex-wrap items-center justify-between gap-3']"
    >
      <slot name="header">
        <div class="min-w-0 space-y-1">
          <LayoutPanelTitle>{{ title }}</LayoutPanelTitle>
          <p
            v-if="subtitle"
            class="text-xs text-muted"
            :class="hintSubtitle ? 'layout-hint' : ''"
          >
            {{ subtitle }}
          </p>
        </div>
        <slot name="actions" />
      </slot>
    </header>
    <slot />
  </section>
</template>
