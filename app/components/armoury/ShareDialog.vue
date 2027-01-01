<script setup lang="ts">
import { useResistanceTexts } from '~/composables/useResistanceTexts'
import { copyText } from '~/utils/clipboard'
import {
  DEFAULT_SHARE_OPTIONS,
  DISCORD_MESSAGE_LENGTH,
  sharedGearSet,
  sharedSetHash,
  summarizeShare,
  type SharedSetProblem,
  type ShareOptions
} from '~/utils/gearShare'
import { WEAPON_SET_NAMES } from '~/utils/gearSlots'
import type { GearSet } from '~/utils/gearStore'

/** Gives a set to others: as a link that contains all of it, or as a file. Shows first what that is. */
const props = defineProps<{
  set: GearSet
  /** Whole address for the part behind `#`. */
  addressOf: (hash: string) => string
}>()
const emit = defineEmits<{ save: [options: ShareOptions] }>()
const open = defineModel<boolean>('open', { required: true })

const { t, locale } = useI18n()
const toast = useToast()
const { characterText } = useResistanceTexts()
const id = useId()

const options = ref<ShareOptions>({ ...DEFAULT_SHARE_OPTIONS })
const summary = computed(() => summarizeShare(props.set, options.value))
const contents = computed(() => [
  { key: 'name', value: summary.value.name || t('armoury.share.noName') },
  { key: 'worn', value: t('armoury.share.items', { count: summary.value.worn }, summary.value.worn) },
  { key: 'jewels', value: String(summary.value.jewels) },
  { key: 'wishes', value: String(summary.value.wishes) },
  { key: 'weaponSet', value: WEAPON_SET_NAMES[props.set.weaponSet] },
  { key: 'character', value: characterText(summary.value.character) }
] as const)
const choices = computed(() => (['notes', 'costs', 'bench'] as const).map(key => ({ key, count: summary.value[key] })))

/** `null` while it is packed. */
const link = shallowRef<{ address: string } | { problem: SharedSetProblem } | null>(null)
const address = computed(() => link.value && 'address' in link.value ? link.value.address : '')
const problem = computed(() => link.value && 'problem' in link.value ? link.value.problem : null)
const isLong = computed(() => address.value.length > DISCORD_MESSAGE_LENGTH)
const numberText = (value: number) => value.toLocaleString(locale.value)

let latest = 0
async function pack() {
  const run = ++latest
  link.value = null
  const packed = await sharedSetHash(sharedGearSet(props.set, options.value))
  if (run === latest) link.value = packed.ok ? { address: props.addressOf(packed.hash) } : { problem: packed.problem }
}
// Every time it starts with the least, so nothing is given away because of an earlier choice.
watch(open, (isOpen) => {
  if (isOpen) options.value = { ...DEFAULT_SHARE_OPTIONS }
})
watch([open, options, () => props.set], () => open.value && void pack(), { immediate: true })

async function copy() {
  const copied = await copyText(address.value)
  toast.add(copied
    ? { title: t('armoury.share.copied'), color: 'success', icon: 'i-lucide-check' }
    : { title: t('armoury.share.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
}
const selectAll = (event: Event) => (event.target as HTMLInputElement).select()
const CAPTION = 'font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase'
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('armoury.share.title')"
    :description="t('armoury.share.help')"
    :ui="{ header: 'shrink-0 py-3', footer: 'block space-y-3' }"
  >
    <template #body>
      <div class="space-y-5 text-sm">
        <section class="space-y-2">
          <h3 :class="CAPTION">
            {{ t('armoury.share.contents') }}
          </h3>
          <dl class="divide-y divide-default border-y border-default">
            <div
              v-for="{ key, value } in contents"
              :key="key"
              class="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 py-1.5"
            >
              <dt class="text-muted">
                {{ t(`armoury.share.parts.${key}`) }}
              </dt>
              <dd class="break-words text-highlighted">
                {{ value }}
              </dd>
            </div>
          </dl>
        </section>
        <section class="space-y-3">
          <h3 :class="CAPTION">
            {{ t('armoury.share.more') }}
          </h3>
          <USwitch
            v-for="{ key, count } in choices"
            :key="key"
            :model-value="options[key]"
            size="sm"
            :disabled="!count"
            :label="t(`armoury.share.options.${key}`, { count })"
            :description="t(`armoury.share.optionHelp.${key}`)"
            :ui="{ description: 'text-xs' }"
            @update:model-value="options = { ...options, [key]: $event }"
          />
        </section>
      </div>
    </template>

    <template #footer>
      <UAlert
        v-if="problem"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :description="t(`armoury.share.problems.${problem === 'unsupported' ? 'unsupported' : 'tooLong'}`)"
      />
      <div
        v-else
        class="space-y-1.5"
      >
        <UInput
          :model-value="address"
          readonly
          :placeholder="t('common.loading')"
          :aria-label="t('armoury.share.link')"
          :aria-describedby="`${id}-length`"
          class="w-full"
          :ui="{ base: 'font-mono text-xs' }"
          @focus="selectAll"
        />
        <p
          :id="`${id}-length`"
          role="status"
          class="text-xs leading-5"
        >
          <template v-if="address">
            {{ t('armoury.share.length', { length: numberText(address.length) }) }}
            {{ t(isLong ? 'armoury.share.long' : 'armoury.share.short', { max: numberText(DISCORD_MESSAGE_LENGTH) }) }}
          </template>
          <template v-else>
            {{ t('common.loading') }}
          </template>
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UButton
          v-if="!problem"
          icon="i-lucide-copy"
          :disabled="!address"
          @click="copy"
        >
          {{ t('armoury.share.copy') }}
        </UButton>
        <UButton
          :color="problem ? 'primary' : 'neutral'"
          :variant="problem ? 'solid' : 'outline'"
          icon="i-lucide-download"
          @click="emit('save', options)"
        >
          {{ t('armoury.share.save') }}
        </UButton>
      </div>
      <p class="text-xs leading-5 text-muted">
        {{ t('armoury.share.final') }}
      </p>
    </template>
  </UModal>
</template>
