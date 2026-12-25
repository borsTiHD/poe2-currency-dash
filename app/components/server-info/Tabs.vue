<script setup lang="ts">
import { HEALTH_ICONS, type ServerHealth, type ServerInfoTab } from '~/utils/serverInfoStatus'

export interface ServerInfoTabItem {
  id: ServerInfoTab
  label: string
  icon: string
  health: ServerHealth
}

const props = defineProps<{
  tabs: ServerInfoTabItem[]
}>()

const active = defineModel<ServerInfoTab>({ required: true })
const { t } = useI18n()

const items = computed(() => props.tabs.map(({ health, ...tab }) => ({
  ...tab,
  hint: health === 'warning' || health === 'error'
    ? { icon: HEALTH_ICONS[health], class: health === 'error' ? 'text-error' : 'text-warning', label: t(`serverInfo.overview.health.${health}`) }
    : undefined
})))
</script>

<template>
  <LayoutPageTabs
    v-model="active"
    :tabs="items"
    :label="t('serverInfo.tabs.label')"
    id-prefix="server-info"
  />
</template>
