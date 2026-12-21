<script setup lang="ts">
import type { GggItemCoverage } from '~~/shared/types/poe'

const props = defineProps<{
  coverage: GggItemCoverage[]
}>()

const { t, locale } = useI18n()

const leagues = computed(() => props.coverage.map(entry => ({
  ...entry,
  summary: t('serverInfo.ggg.coverage.summary', {
    matched: entry.matched.toLocaleString(locale.value),
    traded: entry.traded.toLocaleString(locale.value),
    percent: entry.traded ? Math.floor(entry.matched / entry.traded * 100) : 0
  }),
  groups: [
    { key: 'unknown', count: entry.unknownCount, items: entry.unknown },
    { key: 'withoutLine', count: entry.withoutLineCount, items: entry.withoutLine }
  ].filter(group => group.count > 0)
})))
</script>

<template>
  <div class="space-y-3 border-t border-default pt-4">
    <div class="space-y-1">
      <h3 class="text-sm font-medium text-highlighted">
        {{ t('serverInfo.ggg.coverage.title') }}
      </h3>
      <p class="layout-hint text-xs text-muted">
        {{ t('serverInfo.ggg.coverage.subtitle') }}
      </p>
    </div>
    <div
      v-for="entry in leagues"
      :key="entry.league"
      class="space-y-2 text-sm"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span class="text-muted">{{ entry.league }}</span>
        <span class="font-medium text-highlighted tabular-nums">{{ entry.summary }}</span>
      </div>
      <p
        v-if="entry.unknownCount"
        class="flex items-start gap-2 border border-warning/30 bg-warning/5 px-3 py-2 text-xs text-highlighted"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="mt-0.5 size-3.5 shrink-0 text-warning"
        />
        {{ t('serverInfo.ggg.coverage.refresh', { command: 'pnpm ggg:item-map' }) }}
      </p>
      <details
        v-for="group in entry.groups"
        :key="group.key"
        class="text-xs text-muted"
      >
        <summary class="cursor-pointer hover:text-highlighted">
          {{ t(`serverInfo.ggg.coverage.${group.key}`, { count: group.count }) }}
        </summary>
        <p class="mt-1.5 pl-4 leading-5 break-words">
          {{ group.items.join(', ') }}<template v-if="group.count > group.items.length">
            {{ t('serverInfo.ggg.coverage.more', { count: group.count - group.items.length }) }}
          </template>
        </p>
      </details>
    </div>
  </div>
</template>
