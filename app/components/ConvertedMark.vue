<script setup lang="ts">
import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import { DATA_INFO_NAV_LINK } from '~/utils/navigation'

const props = defineProps<{
  /** Nothing is shown for prices that come straight from trades. */
  conversion?: PriceConversion | null
  itemName: string
  targetName: string
  invert?: boolean
  amount?: number
  /** Only the sign with a title, e.g. inside links. */
  plain?: boolean
}>()

const { t } = useI18n()
const { origin, direct } = useConversionTexts()
const originText = computed(() => props.conversion ? origin(props.conversion, props) : '')
const directText = computed(() => props.conversion ? direct(props.conversion, props) : null)
</script>

<template>
  <span
    v-if="conversion && plain"
    class="font-normal text-info"
    :title="originText"
  >≈</span>
  <UPopover
    v-else-if="conversion"
    mode="hover"
    :open-delay="150"
  >
    <button
      type="button"
      class="relative z-10 inline-flex shrink-0 cursor-help rounded-sm font-normal text-info hover:opacity-80 focus-visible:outline-2 focus-visible:outline-primary"
      :aria-label="t('conversion.label')"
      @click.stop.prevent
    >
      ≈
    </button>
    <template #content>
      <div class="max-w-xs space-y-2 p-3 text-left text-xs leading-5 font-normal whitespace-normal">
        <p class="font-semibold text-highlighted">
          {{ t('conversion.title') }}
        </p>
        <p class="text-muted">
          {{ originText }}
        </p>
        <p
          v-if="directText"
          class="text-toned"
        >
          {{ directText }}
        </p>
        <ULink
          :to="`${DATA_INFO_NAV_LINK.to}#converted`"
          class="underline hover:text-highlighted"
        >{{ t('conversion.more') }}</ULink>
      </div>
    </template>
  </UPopover>
</template>
