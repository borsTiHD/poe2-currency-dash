<script setup lang="ts">
import { pageCount } from '~/utils/marketTable'

const props = defineProps<{
  total: number
  pageSizes: readonly number[]
  /** Table width in px, 0 while unknown. */
  width: number
}>()

const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const { t } = useI18n()
const range = computed(() => ({
  from: props.total ? (page.value - 1) * pageSize.value + 1 : 0,
  to: Math.min(props.total, page.value * pageSize.value),
  total: props.total
}))
const pageSizeOptions = computed(() => props.pageSizes.map(value => ({ label: t('marketTable.perPage', { count: value }), value })))
</script>

<template>
  <footer class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-default px-4 py-3 sm:px-5">
    <span class="text-xs text-muted tabular-nums">{{ t('marketTable.range', range) }}</span>
    <USelect
      v-model="pageSize"
      :items="pageSizeOptions"
      size="xs"
      class="w-36"
      :aria-label="t('marketTable.pageSize')"
    />
    <UPagination
      v-if="pageCount(total, pageSize) > 1"
      v-model:page="page"
      :total="total"
      :items-per-page="pageSize"
      :sibling-count="width > 0 && width < 400 ? 0 : 1"
      size="xs"
      show-edges
      class="sm:ml-auto"
    />
  </footer>
</template>
