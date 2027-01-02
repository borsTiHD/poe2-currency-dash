<script setup lang="ts">
/** Title of a panel, with icon and brass tag (e.g. the range) if wanted, and in the default slot the text of the info window. */
defineProps<{
  icon?: string
  title: string
  tag?: string
  infoLabel: string
  /** For texts that nobody may miss: windows that open on hover stay closed on touch screens. */
  openOnClick?: boolean
}>()
</script>

<template>
  <div class="flex min-w-0 items-center gap-2.5">
    <UIcon
      v-if="icon"
      :name="icon"
      class="size-5 shrink-0 text-primary"
    />
    <LayoutPanelTitle class="whitespace-nowrap">
      {{ title }}
    </LayoutPanelTitle>
    <span
      v-if="tag"
      class="font-condensed text-xs font-semibold tracking-[0.12em] whitespace-nowrap text-primary uppercase"
    >
      {{ tag }}
    </span>
    <UPopover
      :mode="openOnClick ? 'click' : 'hover'"
      :open-delay="150"
      :content="{ side: 'bottom', align: 'start' }"
    >
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-info"
        :aria-label="infoLabel"
      />
      <template #content>
        <div class="max-w-sm space-y-2 p-3 text-xs leading-5">
          <slot />
        </div>
      </template>
    </UPopover>
  </div>
</template>
