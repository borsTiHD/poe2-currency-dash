<script setup lang="ts">
import { copyText } from '~/utils/clipboard'
import { buildModReport, explainUnmatchedMod } from '~/utils/modDiagnostics'
import type { ItemSearchModel } from '~/utils/tradeItemSearch'
import type { MatchedMod, ModMatchResult, TradeStatIndex } from '~/utils/tradeStatMatch'

const props = defineProps<{
  model: ItemSearchModel
  mods: ModMatchResult
  index: TradeStatIndex
  /** Text as it was pasted. */
  source: string
  /** When the stat list was refreshed (ISO date). */
  listDate: string
}>()

const { t, locale } = useI18n()
const toast = useToast()
const appVersion = useRuntimeConfig().public.appVersion

const open = ref(false)
const hasProblems = computed(() => props.mods.unmatched.length > 0)
const label = computed(() => hasProblems.value
  ? t('priceCheck.details.openProblems', props.mods.unmatched.length)
  : t('priceCheck.details.open'))

/** Comparing with the whole list is only worth it once someone looks. */
const problems = computed(() => open.value ? props.mods.unmatched.map(mod => explainUnmatchedMod(mod, props.index)) : [])
const listDateText = computed(() => new Date(props.listDate).toLocaleDateString(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }))

function idsOf(mod: MatchedMod): string {
  return [...mod.ids, ...mod.localIds].join(', ')
}

function valueOf(mod: MatchedMod): string {
  return mod.value?.toLocaleString(locale.value, { maximumFractionDigits: 2 }) ?? ''
}

async function copyReport() {
  const copied = await copyText(buildModReport({
    item: props.model.item,
    mods: props.mods,
    problems: problems.value,
    model: props.model,
    source: props.source,
    appVersion: String(appVersion),
    listDate: props.listDate
  }))
  toast.add(copied
    ? { title: t('priceCheck.details.copied'), color: 'success', icon: 'i-lucide-check' }
    : { title: t('priceCheck.details.copyFailed'), color: 'error', icon: 'i-lucide-circle-alert' })
}

const sectionTitle = 'mb-1.5 font-condensed text-[11px] font-semibold tracking-[0.14em] text-muted uppercase'
</script>

<template>
  <UTooltip :text="label">
    <UButton
      :color="hasProblems ? 'warning' : 'neutral'"
      :variant="hasProblems ? 'subtle' : 'ghost'"
      size="xs"
      icon="i-lucide-bug"
      :aria-label="label"
      @click="open = true"
    />
  </UTooltip>

  <UModal
    v-model:open="open"
    :title="t('priceCheck.details.title')"
    :description="t('priceCheck.details.description', { date: listDateText })"
    :ui="{ content: 'sm:max-w-2xl', header: 'shrink-0 py-3', footer: 'justify-end' }"
  >
    <template #body>
      <div class="space-y-5 text-sm">
        <section>
          <h3 :class="sectionTitle">
            {{ t('priceCheck.details.problems', { count: problems.length }) }}
          </h3>
          <p
            v-if="!problems.length"
            class="flex items-center gap-2 text-muted"
          >
            <UIcon
              name="i-lucide-circle-check"
              class="size-4 shrink-0 text-success"
            />
            {{ t('priceCheck.details.noProblems') }}
          </p>
          <ul
            v-else
            class="space-y-3"
          >
            <li
              v-for="(problem, i) in problems"
              :key="i"
              class="space-y-1 border border-default p-3"
            >
              <p class="font-medium break-words text-highlighted">
                {{ problem.text }}
                <span class="text-xs font-normal text-dimmed">({{ t(`priceCheck.kinds.${problem.kind}`) }})</span>
              </p>
              <p class="text-muted">
                {{ t(`priceCheck.details.reasons.${problem.reason}`, { kinds: problem.listedAs.map(kind => t(`priceCheck.kinds.${kind}`)).join(', ') }) }}
              </p>
              <template v-if="problem.similar.length">
                <p class="text-xs text-muted">
                  {{ t('priceCheck.details.similar') }}
                </p>
                <ul class="list-disc space-y-0.5 pl-4 text-xs text-default">
                  <li
                    v-for="text in problem.similar"
                    :key="text"
                    class="break-words"
                  >
                    {{ text }}
                  </li>
                </ul>
              </template>
            </li>
          </ul>
        </section>

        <section v-if="mods.matched.length">
          <h3 :class="sectionTitle">
            {{ t('priceCheck.details.matched', { count: mods.matched.length }) }}
          </h3>
          <ul class="divide-y divide-default">
            <li
              v-for="(mod, i) in mods.matched"
              :key="i"
              class="py-2"
            >
              <div class="flex items-baseline justify-between gap-3">
                <p class="min-w-0 break-words text-highlighted">
                  {{ mod.text }}
                  <span class="text-xs text-dimmed">({{ t(`priceCheck.kinds.${mod.kind}`) }})</span>
                </p>
                <span
                  v-if="mod.value !== undefined"
                  class="shrink-0 text-xs text-muted tabular-nums"
                >{{ t('priceCheck.details.value', { value: valueOf(mod) }) }}</span>
              </div>
              <p class="text-xs break-words text-muted">
                {{ mod.statText }}
              </p>
              <p class="font-mono text-[11px] break-all text-dimmed">
                {{ idsOf(mod) }}
              </p>
            </li>
          </ul>
        </section>

        <section v-if="mods.ignored.length">
          <h3 :class="sectionTitle">
            {{ t('priceCheck.details.ignored', { count: mods.ignored.length }) }}
          </h3>
          <ul class="space-y-0.5 text-xs leading-5 text-muted">
            <li
              v-for="(line, i) in mods.ignored"
              :key="i"
              class="break-words"
            >
              {{ line }}
            </li>
          </ul>
        </section>
      </div>
    </template>
    <template #footer>
      <UButton
        color="neutral"
        variant="outline"
        icon="i-lucide-copy"
        @click="copyReport"
      >
        {{ t('priceCheck.details.copy') }}
      </UButton>
    </template>
  </UModal>
</template>
