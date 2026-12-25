<script setup lang="ts">
import type { ExchangeType } from '~~/shared/types/poe'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { useReloadTrackedPrices, useTrackedItems } from '~/composables/usePoeApi'
import { missingItemReason } from '~/utils/missingItem'
import { trackedProfileLabel } from '~/utils/trackedProfile'

const props = defineProps<{
  id: string
  type: ExchangeType
  league: string
}>()

const { t } = useI18n()
const { formatTime } = useLocalDateTime()
const { isNotRecorded, summary } = useRecording()
const trackedQuery = useTrackedItems(toRef(props, 'id'), computed(() => props.type === TRACKED_ITEMS_TYPE))
const tracked = computed(() => trackedQuery.data.value)

const reason = computed(() => missingItemReason({
  id: props.id,
  type: props.type,
  leagueNotRecorded: isNotRecorded(props.league, props.type),
  tracked: tracked.value,
  failed: trackedQuery.isError.value
}))

const name = computed(() => {
  const profile = tracked.value?.items.find(item => item.id === props.id)
  return profile ? trackedProfileLabel(profile) : props.id
})

// The price may have arrived since this page loaded its data.
const reloadPrices = useReloadTrackedPrices()
watch(reason, (value) => {
  if (value === 'noPrice') void reloadPrices()
}, { immediate: true })

const text = computed(() => {
  switch (reason.value) {
    case 'fetching':
      return { title: t('detail.missing.noPriceTitle', { name: name.value }), description: t('detail.missing.fetching') }
    case 'noPrice':
      return {
        title: t('detail.missing.noPriceTitle', { name: name.value }),
        description: tracked.value?.nextRunAt
          ? t('detail.missing.noPriceUntil', { time: formatTime(tracked.value.nextRunAt, { hour: '2-digit', minute: '2-digit' }) })
          : t('detail.missing.noPrice')
      }
    case 'otherLeague':
      return {
        title: t('detail.missing.noPriceTitle', { name: name.value }),
        description: t('detail.missing.otherLeague', { league: props.league, leagues: summary.value.leagues })
      }
    case 'untracked':
      return { title: t('detail.missing.untrackedTitle'), description: t('detail.missing.untracked', { id: props.id }) }
    default:
      return {
        title: t('detail.notFoundTitle'),
        description: t('detail.notFoundDescription', { id: props.id, type: t(`categories.${props.type}`), league: props.league })
      }
  }
})
</script>

<template>
  <div
    v-if="reason === 'checking'"
    class="flex items-center justify-center gap-2 border border-default bg-elevated py-14 text-sm text-muted"
  >
    <UIcon
      name="i-lucide-loader-circle"
      class="size-4 animate-spin text-primary"
    />
    {{ t('common.loading') }}
  </div>
  <UAlert
    v-else
    color="neutral"
    variant="subtle"
    role="status"
    :icon="reason === 'fetching' ? 'i-lucide-loader-circle' : reason === 'noPrice' || reason === 'otherLeague' ? 'i-lucide-clock' : 'i-lucide-search-x'"
    :title="text.title"
    :description="text.description"
    :ui="reason === 'fetching' ? { icon: 'animate-spin' } : undefined"
  />
</template>
