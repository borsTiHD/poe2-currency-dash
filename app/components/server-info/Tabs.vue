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
const buttons = ref<HTMLButtonElement[]>([])

function healthHint(health: ServerHealth): string {
  return health === 'warning' || health === 'error' ? t(`serverInfo.overview.health.${health}`) : ''
}

function focusTab(index: number) {
  const count = props.tabs.length
  const next = (index + count) % count
  active.value = props.tabs[next]!.id
  void nextTick(() => buttons.value[next]?.focus())
}

function onKeydown(event: KeyboardEvent, index: number) {
  if (event.key === 'ArrowRight') focusTab(index + 1)
  else if (event.key === 'ArrowLeft') focusTab(index - 1)
  else if (event.key === 'Home') focusTab(0)
  else if (event.key === 'End') focusTab(props.tabs.length - 1)
  else return
  event.preventDefault()
}
</script>

<template>
  <div
    role="tablist"
    :aria-label="t('serverInfo.tabs.label')"
    class="-mx-2.5 flex h-11 items-stretch gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
  >
    <button
      v-for="(tab, index) in tabs"
      :id="`server-info-tab-${tab.id}`"
      :key="tab.id"
      ref="buttons"
      type="button"
      role="tab"
      :aria-selected="active === tab.id"
      :aria-controls="`server-info-panel-${tab.id}`"
      :tabindex="active === tab.id ? 0 : -1"
      class="relative inline-flex shrink-0 cursor-pointer items-center gap-2 px-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      :class="active === tab.id ? 'text-highlighted' : 'text-muted hover:text-highlighted'"
      @click="active = tab.id"
      @keydown="onKeydown($event, index)"
    >
      <UIcon
        :name="tab.icon"
        class="size-4"
        :class="active === tab.id ? 'text-primary' : ''"
      />
      <span>{{ tab.label }}</span>
      <UIcon
        v-if="tab.health === 'warning' || tab.health === 'error'"
        :name="HEALTH_ICONS[tab.health]"
        class="size-3.5"
        :class="tab.health === 'error' ? 'text-error' : 'text-warning'"
        :aria-label="healthHint(tab.health)"
        role="img"
      />
      <span
        v-if="active === tab.id"
        class="absolute inset-x-2.5 bottom-0 h-0.5 bg-primary"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
