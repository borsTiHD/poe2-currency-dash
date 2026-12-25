<script setup lang="ts">
import type { AdminAlertChannel, AdminAlertRule, AlertRuleEntry, AlertRuleErrors } from '~~/shared/types/poe'
import type { AdminSaveResult } from '~/composables/useAdminChange'
import { alertRuleObstacle } from '~/utils/alertRuleForm'
import { currencyDetailLink } from '~/utils/routes'

const props = defineProps<{
  rules: ReturnType<typeof useAdminAlertRules>
}>()

const { t } = useI18n()
const toast = useToast()
const { formatDateTime } = useLocalDateTime()
const { exact, sentence, valueLabel } = useAlertTexts()
const { gggExchangeEnabled } = useAppFeatures()
const { info: recording } = useRecording()

const state = computed(() => props.rules.data.value)
const saving = computed(() => props.rules.saving.value)
const editable = computed(() => state.value?.status === 'ok')
const activeCount = computed(() => state.value?.rules.filter(rule => rule.enabled).length ?? 0)
const hasActiveChannel = computed(() => state.value?.channels.some(channel => channel.status === 'active') ?? false)

const CHANNEL_ICONS: Record<AdminAlertChannel['status'], string> = {
  active: 'i-lucide-check',
  off: 'i-lucide-bell-off',
  invalid: 'i-lucide-triangle-alert'
}

const CHANNEL_COLORS: Record<AdminAlertChannel['status'], string> = {
  active: 'text-success',
  off: 'text-dimmed',
  invalid: 'text-warning'
}

function channelNote(channel: AdminAlertChannel): string {
  return [
    channel.type ? t(`admin.alerts.channelTypes.${channel.type}`) : '',
    channel.status === 'active' ? '' : t(`admin.alerts.channelStatus.${channel.status}`)
  ].filter(Boolean).join(' · ')
}

const testing = ref<string | null>(null)

async function sendTest(channel: AdminAlertChannel) {
  testing.value = channel.id
  const result = await props.rules.testChannel(channel.id)
  testing.value = null
  if (result.ok) {
    toast.add({ title: t('admin.alerts.test.sent', { name: channel.id }), description: t('admin.alerts.test.sentHint'), color: 'success', icon: 'i-lucide-send' })
    return
  }
  if (result.reason === 'refused' && result.failure === 'login') return
  toast.add({
    title: t('admin.alerts.test.failed', { name: channel.id }),
    description: testFailureText(result),
    color: 'error',
    icon: 'i-lucide-circle-alert'
  })
}

function testFailureText(result: Exclude<Awaited<ReturnType<typeof props.rules.testChannel>>, { ok: true }>): string {
  switch (result.reason) {
    case 'http': return t('admin.alerts.test.http', { status: result.status })
    case 'timeout': return t('admin.alerts.test.timeout')
    case 'network': return t('admin.alerts.test.network') + (result.code ? ` (${result.code})` : '')
    case 'refused': return t(result.failure === 'gone' ? 'admin.alerts.test.inactive' : 'admin.alerts.test.refused')
  }
}

const formOpen = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const formSource = ref<AdminAlertRule>()
/** New form state for every opening. */
const formKey = ref(0)

function ruleName(rule: AdminAlertRule): string {
  return rule.label ?? rule.item.name
}

function openForm(mode: 'create' | 'edit', source?: AdminAlertRule) {
  formMode.value = mode
  formSource.value = source
  formKey.value++
  formOpen.value = true
}

function duplicate(rule: AdminAlertRule) {
  const known = new Set(state.value?.channels.map(channel => channel.id))
  openForm('create', {
    ...rule,
    id: '',
    label: rule.label ? t('admin.items.copyLabel', { name: rule.label }) : undefined,
    channels: rule.channels.filter(id => known.has(id))
  })
}

function save(rule: AlertRuleEntry): Promise<AdminSaveResult<AlertRuleErrors>> {
  return formMode.value === 'create' ? props.rules.create(rule) : props.rules.update(rule)
}

function onSaved(name: string) {
  formOpen.value = false
  toast.add({ title: t('admin.items.saved', { name }), color: 'success', icon: 'i-lucide-check' })
}

function reportFailure(result: AdminSaveResult<AlertRuleErrors>) {
  if (result.ok || result.failure === 'login') return
  const description = result.errors.enabled === 'limit'
    ? t('admin.alerts.errors.limit', { max: state.value?.maxRules ?? 0 })
    : t(result.failure === 'validation' ? 'admin.failures.failed' : `admin.failures.${result.failure}`)
  toast.add({ title: t('admin.notSaved'), description, color: 'error', icon: 'i-lucide-circle-alert' })
}

const switching = ref<string | null>(null)
async function setEnabled(rule: AdminAlertRule, enabled: boolean) {
  switching.value = rule.id
  reportFailure(await props.rules.setEnabled(rule.id, enabled))
  switching.value = null
}

const deleteOpen = ref(false)
const deleteTarget = ref<AdminAlertRule>()

function askDelete(rule: AdminAlertRule) {
  deleteTarget.value = rule
  deleteOpen.value = true
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target) return
  const result = await props.rules.remove(target.id)
  deleteOpen.value = false
  if (result.ok) toast.add({ title: t('admin.items.deleted', { name: ruleName(target) }), color: 'success', icon: 'i-lucide-trash-2' })
  else reportFailure(result)
}

/** Without any active channel the notice above the list says it once for all rules. */
function obstacleText(rule: AdminAlertRule): string | null {
  if (!state.value?.enabled || !rule.enabled) return null
  const obstacle = alertRuleObstacle(rule, { channels: state.value.channels, recording: recording.value, gggExchangeEnabled: gggExchangeEnabled.value })
  return obstacle && (obstacle !== 'channel' || hasActiveChannel.value) ? t(`admin.alerts.obstacles.${obstacle}`) : null
}

function badges(rule: AdminAlertRule): string[] {
  return [
    rule.league ?? t('serverInfo.alerts.allLeagues'),
    t(`categories.${rule.type}`),
    t('serverInfo.alerts.cooldown', { minutes: exact(rule.cooldownMinutes) }),
    ...rule.channels
  ]
}
</script>

<template>
  <section
    v-if="state"
    class="border border-default bg-elevated"
  >
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-default px-4 py-3 sm:px-5">
      <div class="min-w-0 space-y-1">
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
          {{ t('admin.alerts.title') }}
        </h2>
        <p class="text-xs text-muted tabular-nums">
          {{ t('admin.items.active', { count: activeCount, max: state.maxRules }) }}
        </p>
      </div>
      <UButton
        icon="i-lucide-plus"
        size="sm"
        :disabled="!editable"
        @click="openForm('create')"
      >
        {{ t('admin.alerts.add') }}
      </UButton>
    </header>

    <div class="space-y-4 p-4 sm:p-5">
      <UAlert
        v-if="!state.enabled"
        color="warning"
        variant="subtle"
        icon="i-lucide-info"
        :description="t('serverInfo.alerts.disabled')"
      />
      <UAlert
        v-if="state.status !== 'ok' && (state.enabled || state.status !== 'unreadable')"
        color="warning"
        variant="subtle"
        icon="i-lucide-lock"
        :title="t(`admin.fileStatus.${state.status}.title`)"
        :description="t(`admin.fileStatus.${state.status}.description`)"
      />
      <template v-if="state.status === 'ok' || state.status === 'readOnly'">
        <UAlert
          v-if="!hasActiveChannel"
          color="warning"
          variant="subtle"
          icon="i-lucide-bell-off"
          :title="t('admin.alerts.noActiveChannelTitle')"
          :description="t('admin.alerts.noActiveChannelDescription')"
        />
        <div
          v-if="state.channels.length"
          class="space-y-1.5 text-xs text-muted"
        >
          <p>{{ t('admin.alerts.channels') }}</p>
          <ul class="flex flex-wrap gap-2">
            <li
              v-for="channel in state.channels"
              :key="channel.id"
              class="flex max-w-full flex-wrap items-center gap-x-2 border border-default bg-default py-1 pr-1 pl-2.5"
            >
              <UIcon
                :name="CHANNEL_ICONS[channel.status]"
                class="size-3.5 shrink-0"
                :class="CHANNEL_COLORS[channel.status]"
              />
              <span class="min-w-0 py-1 pr-1.5 wrap-anywhere">
                <span class="font-medium text-toned">{{ channel.id }}</span>
                {{ channelNote(channel) }}
              </span>
              <UButton
                v-if="channel.status === 'active' && state.enabled"
                color="neutral"
                variant="ghost"
                size="xs"
                icon="i-lucide-send"
                :loading="testing === channel.id"
                :disabled="testing !== null"
                :aria-label="t('admin.alerts.test.sendTo', { name: channel.id })"
                @click="sendTest(channel)"
              >
                {{ t('admin.alerts.test.send') }}
              </UButton>
            </li>
          </ul>
        </div>

        <p
          v-if="!state.rules.length"
          class="border border-dashed border-accented px-4 py-8 text-center text-sm text-muted"
        >
          {{ t('admin.alerts.empty') }}
        </p>
        <ul
          v-else
          class="divide-y divide-default border border-default bg-default"
        >
          <li
            v-for="rule in state.rules"
            :key="rule.id"
            class="flex flex-wrap items-center gap-x-4 gap-y-3 p-3 sm:flex-nowrap"
          >
            <USwitch
              :model-value="rule.enabled"
              :disabled="!editable || saving"
              :loading="switching === rule.id"
              :aria-label="t('admin.alerts.toggle', { name: ruleName(rule) })"
              :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
              @update:model-value="setEnabled(rule, $event)"
            />
            <div class="min-w-0 flex-1 space-y-1.5">
              <p
                class="flex items-center gap-2 text-sm font-medium wrap-anywhere"
                :class="rule.enabled ? 'text-highlighted' : 'text-muted'"
              >
                <img
                  v-if="rule.item.image"
                  :src="rule.item.image"
                  alt=""
                  class="size-5 shrink-0 object-contain"
                  loading="lazy"
                >
                {{ ruleName(rule) }}
              </p>
              <p class="text-xs leading-5 text-toned wrap-anywhere">
                {{ sentence(rule, rule.item.name, rule.target.name) }}
              </p>
              <p class="font-mono text-[11px] text-dimmed wrap-anywhere">
                {{ rule.id }}
              </p>
              <div class="flex flex-wrap gap-1.5">
                <UBadge
                  v-for="badge in badges(rule)"
                  :key="badge"
                  color="neutral"
                  variant="subtle"
                  size="sm"
                  class="max-w-full wrap-anywhere"
                >
                  {{ badge }}
                </UBadge>
              </div>
              <p
                v-if="obstacleText(rule)"
                class="flex items-start gap-1.5 text-xs leading-5 text-warning"
              >
                <UIcon
                  name="i-lucide-triangle-alert"
                  class="mt-0.5 size-4 shrink-0"
                />
                {{ obstacleText(rule) }}
              </p>
              <ul
                v-if="rule.states.length"
                class="space-y-1 text-xs leading-5 text-muted"
              >
                <li
                  v-for="entry in rule.states"
                  :key="entry.league"
                  class="wrap-anywhere"
                >
                  <span class="mr-1 text-toned">{{ entry.league }}:</span>
                  <template v-if="rule.enabled">
                    <span :class="entry.active ? 'text-warning' : ''">{{ t(entry.active ? 'serverInfo.alerts.active' : 'serverInfo.alerts.idle') }}</span>
                    ({{ valueLabel(rule, entry, rule.target.name) }}) ·
                  </template>
                  {{ entry.lastTriggeredAt
                    ? t('admin.alerts.lastTriggered', { time: formatDateTime(entry.lastTriggeredAt, { dateStyle: 'short', timeStyle: 'short' }) })
                    : t('admin.alerts.neverTriggered') }}
                  <span
                    v-if="entry.lastError"
                    class="block text-error"
                  >{{ t('admin.alerts.deliveryError', { error: entry.lastError }) }}</span>
                </li>
              </ul>
              <p
                v-else-if="rule.enabled && state.enabled && hasActiveChannel && !obstacleText(rule)"
                class="text-xs text-muted"
              >
                {{ t('admin.alerts.notChecked') }}
              </p>
            </div>
            <div class="flex w-full justify-end gap-1 sm:w-auto">
              <UButton
                :to="currencyDetailLink(rule.itemId, { type: rule.type, league: rule.league, target: rule.targetId })"
                color="neutral"
                variant="ghost"
                icon="i-lucide-chart-candlestick"
                :aria-label="t('admin.items.history', { name: rule.item.name })"
                :title="t('serverInfo.trackedViewHistory')"
              />
              <UButton
                color="neutral"
                variant="ghost"
                icon="i-lucide-pencil"
                :disabled="!editable || saving"
                :aria-label="t('admin.items.editNamed', { name: ruleName(rule) })"
                :title="t('admin.alerts.edit')"
                @click="openForm('edit', rule)"
              />
              <UButton
                color="neutral"
                variant="ghost"
                icon="i-lucide-copy"
                :disabled="!editable || saving"
                :aria-label="t('admin.items.duplicateNamed', { name: ruleName(rule) })"
                :title="t('admin.items.duplicate')"
                @click="duplicate(rule)"
              />
              <UButton
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                :disabled="!editable || saving"
                :aria-label="t('admin.items.deleteNamed', { name: ruleName(rule) })"
                :title="t('admin.items.delete')"
                @click="askDelete(rule)"
              />
            </div>
          </li>
        </ul>
      </template>

      <AdminFileOnlyEntries
        :entries="state.fileOnly"
        reasons="admin.alerts.fileOnlyReasons"
      />

      <p class="text-xs text-muted">
        {{ t('serverInfo.trackedConfig') }}:
        <span class="font-mono text-dimmed break-all">{{ state.configPath }}</span>
      </p>
    </div>

    <UModal
      v-model:open="formOpen"
      :title="t(formMode === 'create' ? 'admin.alerts.add' : 'admin.alerts.edit')"
      :description="t('admin.alerts.formDescription')"
      :dismissible="false"
      :ui="{ content: 'sm:max-w-2xl', header: 'shrink-0 py-3' }"
    >
      <template #body>
        <AdminAlertRuleForm
          :key="formKey"
          :state="state"
          :mode="formMode"
          :source="formSource"
          :saving="saving"
          :save="save"
          @saved="onSaved"
          @cancel="formOpen = false"
        />
      </template>
    </UModal>

    <AdminConfirmModal
      v-model:open="deleteOpen"
      :title="t('admin.items.deleteTitle', { name: deleteTarget ? ruleName(deleteTarget) : '' })"
      :description="t('admin.alerts.deleteDescription')"
      :confirm-label="t('admin.items.delete')"
      :loading="saving"
      @confirm="confirmDelete"
    />
  </section>
</template>
