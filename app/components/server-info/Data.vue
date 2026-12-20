<script setup lang="ts">
import type { ServerInfoResponse } from '~~/shared/types/poe'
import { formatBytes } from '~/utils/bytes'
import { rateDatabaseSize, type DatabaseSizeLevel } from '~~/shared/utils/databaseSizeRating'

const props = defineProps<{
  info: ServerInfoResponse
}>()

const { t, locale } = useI18n()
const info = computed(() => props.info)

const databaseLabel = computed(() => {
  const dialect = info.value.database
  if (dialect === 'postgres') return t('serverInfo.databasePostgres')
  if (dialect === 'sqlite') return t('serverInfo.databaseSqlite')
  return t('serverInfo.databaseUnknown')
})
const DATABASE_TABLE_LIMIT = 5
const DATABASE_FREE_DETAIL_BYTES = 1024 ** 2
const DATABASE_LEVEL_COLORS: Record<DatabaseSizeLevel, 'success' | 'warning' | 'error'> = {
  good: 'success',
  moderate: 'warning',
  high: 'error'
}
const repositoryUrl = useRuntimeConfig().public.repositoryUrl
const databaseSizeDocsUrl = repositoryUrl ? `${repositoryUrl}/blob/main/docs/database-size.md` : ''
const databaseSize = computed(() => {
  const size = info.value?.databaseSize
  const dialect = info.value?.database
  if (!size || !dialect) return null
  const format = (bytes: number) => formatBytes(bytes, locale.value)
  const rating = rateDatabaseSize(dialect, size)
  const details: string[] = [t('serverInfo.databaseSizeSnapshots', { count: size.snapshotCount.toLocaleString(locale.value) })]
  if (size.walBytes) details.push(t('serverInfo.databaseSizeWal', { size: format(size.walBytes) }))
  if (size.freeBytes !== null && size.freeBytes >= DATABASE_FREE_DETAIL_BYTES) details.push(t('serverInfo.databaseSizeFree', { size: format(size.freeBytes) }))
  if (size.tables.length > 0) {
    const appBytes = size.tables.reduce((sum, table) => sum + table.bytes, 0)
    details.push(t('serverInfo.databaseSizeAppTables', { size: format(appBytes) }))
  }
  const hints: string[] = []
  if (rating.walHint) hints.push(t('serverInfo.databaseSizeHints.wal'))
  if (rating.vacuumHint) hints.push(t('serverInfo.databaseSizeHints.vacuum'))
  return {
    total: format(size.totalBytes),
    level: rating.level,
    levelColor: DATABASE_LEVEL_COLORS[rating.level],
    levelLabel: t(`serverInfo.databaseSizeLevels.${rating.level}`),
    levelText: t(`serverInfo.databaseSizeAssessment.${dialect}.${rating.level}`),
    projection: rating.projectedBytes === null || rating.projectedLevel === null
      ? null
      : {
          text: t('serverInfo.databaseSizeProjection', { size: format(rating.projectedBytes), days: size.retentionDays }),
          level: rating.projectedLevel,
          levelColor: DATABASE_LEVEL_COLORS[rating.projectedLevel],
          levelLabel: t(`serverInfo.databaseSizeLevels.${rating.projectedLevel}`)
        },
    details,
    hints,
    tables: size.tables.slice(0, DATABASE_TABLE_LIMIT).map(table => ({ name: table.name, size: format(table.bytes) }))
  }
})
</script>

<template>
  <section class="border border-default bg-elevated">
    <header class="border-b border-default px-4 py-3 sm:px-5">
      <div class="space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('serverInfo.databaseTitle') }}
        </h2>
        <p class="text-xs text-muted">
          {{ t('serverInfo.databaseSubtitle') }}
        </p>
      </div>
    </header>
    <div class="p-4 sm:p-5 space-y-4">
      <dl class="divide-y divide-default text-sm">
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.database') }}
          </dt>
          <dd class="font-medium text-highlighted">
            {{ databaseLabel }}
          </dd>
        </div>
        <div
          v-if="databaseSize"
          class="space-y-2 py-2"
        >
          <div class="flex items-start justify-between gap-4">
            <dt class="text-muted shrink-0">
              {{ t('serverInfo.databaseSize') }}
            </dt>
            <dd class="text-right">
              <span class="inline-flex items-center gap-2">
                <span class="font-medium text-highlighted tabular-nums">{{ databaseSize.total }}</span>
                <UBadge
                  :color="databaseSize.levelColor"
                  variant="subtle"
                  size="sm"
                >
                  {{ databaseSize.levelLabel }}
                </UBadge>
              </span>
              <span class="block text-xs text-muted tabular-nums">
                {{ databaseSize.details.join(' · ') }}
              </span>
              <span
                v-for="table in databaseSize.tables"
                :key="table.name"
                class="block font-mono text-xs text-muted tabular-nums"
              >
                {{ table.name }} {{ table.size }}
              </span>
            </dd>
          </div>
          <div
            v-if="databaseSize.projection"
            class="flex items-center justify-between gap-4 text-xs"
          >
            <span class="text-muted">{{ databaseSize.projection.text }}</span>
            <UBadge
              :color="databaseSize.projection.levelColor"
              variant="subtle"
              size="sm"
              class="shrink-0"
            >
              {{ databaseSize.projection.levelLabel }}
            </UBadge>
          </div>
          <p
            class="text-xs leading-5"
            :class="databaseSize.level === 'good' ? 'layout-hint text-muted' : 'text-toned'"
          >
            {{ databaseSize.levelText }}
            <ULink
              v-if="databaseSizeDocsUrl"
              :to="databaseSizeDocsUrl"
              target="_blank"
              class="text-primary hover:underline"
            >
              {{ t('serverInfo.databaseSizeDocs') }}
            </ULink>
          </p>
          <p
            v-for="hint in databaseSize.hints"
            :key="hint"
            class="text-xs leading-5 text-warning"
          >
            {{ hint }}
          </p>
        </div>
        <div class="flex items-center justify-between gap-4 py-2">
          <dt class="text-muted">
            {{ t('serverInfo.retention') }}
          </dt>
          <dd class="font-medium text-highlighted tabular-nums">
            {{ t('serverInfo.retentionValue', { count: info.snapshots.retentionDays }) }}
          </dd>
        </div>
      </dl>
    </div>
  </section>
</template>
