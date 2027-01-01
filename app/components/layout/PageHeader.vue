<script setup lang="ts">
/** Dark band at the top of a page: title, explanation and, in the default slot, filters or status. */
defineProps<{
  title: string
  subtitle: string
  /** The subtitle stays when explanatory texts are hidden. */
  fixedSubtitle?: boolean
  /** Layout of title and default slot. */
  contentClass?: string
}>()

const darkScope = 'dark'
</script>

<template>
  <section
    :class="darkScope"
    class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
  >
    <UContainer :class="contentClass ?? 'flex flex-col gap-5 py-6'">
      <div class="max-w-2xl space-y-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="min-w-0 wrap-break-word font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
            {{ title }}
          </h1>
          <slot name="badge" />
        </div>
        <p
          class="text-sm leading-6 text-muted"
          :class="fixedSubtitle ? '' : 'layout-hint'"
        >
          {{ subtitle }}
        </p>
      </div>
      <slot />
    </UContainer>
    <slot name="tabs" />
  </section>
</template>
