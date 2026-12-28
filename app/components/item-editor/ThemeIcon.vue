<script setup lang="ts">
import { MOD_THEMES, type ModTheme } from '~/utils/modThemes'

/** Colored symbol for what a mod is about; the name next to it says the same, so screen readers skip it. */
defineProps<{ theme: ModTheme }>()
const { t } = useI18n()
</script>

<template>
  <span
    class="inline-flex size-5 shrink-0 items-center justify-center rounded-sm bg-current/15"
    :class="MOD_THEMES[theme].color"
    :title="t(`itemEditor.themes.${theme}`)"
    aria-hidden="true"
  >
    <UIcon
      :name="MOD_THEMES[theme].icon"
      class="size-3.5"
    />
  </span>
</template>
