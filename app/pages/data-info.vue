<script setup lang="ts">
import {
  EXCHANGE_PROVIDER_URLS,
  GGG_EXCHANGE_SOURCE_NAME,
  GGG_EXCHANGE_SOURCE_URL,
  GOLD_FEE_SOURCE_NAME,
  GOLD_FEE_SOURCE_PAGE_URL,
  TRACKED_ITEMS_SOURCE_NAME,
  TRACKED_ITEMS_SOURCE_URL,
  formatSnapshotIntervalLabel
} from '~~/shared/types/constants'
import { GGG_PRICE_MIN_TURNOVER } from '~~/shared/utils/gggPrices'

const { t } = useI18n()
const darkScope = 'dark'
const demoBuild = useDemoBuild()
const demoFixture = useDemoFixtureInfo()
const features = useAppFeatures()
const recording = useRecording()

const provider = computed(() => features.exchangeProvider.value)
const ggg = computed(() => demoBuild || features.gggPrices.value)
const marksConversions = computed(() => provider.value === 'poe.ninja')
const cacheMinutes = computed(() => features.exchangeCacheMinutes.value)

interface SourceRow {
  key: string
  what: string
  source: string
  url: string
  how: string
  updated: string
}

const sources = computed<SourceRow[]>(() => {
  const providerSource = { source: provider.value, url: EXCHANGE_PROVIDER_URLS[provider.value], updated: t('dataInfo.sources.cached', { minutes: cacheMinutes.value }) }
  const providerExchange = { ...providerSource, how: t('dataInfo.sources.exchangeProviderHow', { provider: provider.value }) }
  return [
    ...(ggg.value
      ? [
          { key: 'exchange', what: t('dataInfo.sources.exchange'), source: GGG_EXCHANGE_SOURCE_NAME, url: GGG_EXCHANGE_SOURCE_URL, how: t('dataInfo.sources.exchangeHow'), updated: t('dataInfo.sources.exchangeUpdated') },
          { key: 'other', what: t('dataInfo.sources.other'), ...providerExchange }
        ]
      : [{ key: 'exchange', what: t('dataInfo.sources.exchange'), ...providerExchange }]),
    { key: 'uniques', what: t('dataInfo.sources.uniques'), ...providerSource, how: t('dataInfo.sources.uniquesHow', { provider: provider.value }) },
    ...(features.tradeEnabled.value
      ? [{
          key: 'tracked',
          what: t('dataInfo.sources.tracked'),
          source: TRACKED_ITEMS_SOURCE_NAME,
          url: TRACKED_ITEMS_SOURCE_URL,
          how: t('dataInfo.sources.trackedHow', { sample: features.tradePriceSampleSize.value, method: t(`dataSource.priceMethod.${features.tradePriceMethod.value}`) }),
          updated: t('dataInfo.sources.trackedUpdated', { interval: formatSnapshotIntervalLabel(features.tradeIntervalMinutes.value) })
        }]
      : []),
    { key: 'gold', what: t('dataInfo.sources.gold'), source: GOLD_FEE_SOURCE_NAME, url: GOLD_FEE_SOURCE_PAGE_URL, how: t('dataInfo.sources.goldHow'), updated: t('dataInfo.sources.goldUpdated') }
  ]
})

const shortPoints = computed(() => [
  ggg.value ? t('dataInfo.short.ggg') : t('dataInfo.short.provider', { provider: provider.value }),
  t('dataInfo.short.average'),
  t('dataInfo.short.accuracy'),
  ...(marksConversions.value ? [t('dataInfo.short.converted')] : [])
])

const priceSteps = computed(() => [
  t('dataInfo.price.step1'),
  t('dataInfo.price.step2'),
  t('dataInfo.price.step3', { turnover: GGG_PRICE_MIN_TURNOVER }),
  t('dataInfo.price.step4')
])

const accuracyRows = computed(() => [
  { turnover: t('dataInfo.accuracy.over', { value: 500 }), typical: '3 %', worst: t('dataInfo.accuracy.upTo', { value: 9 }) },
  { turnover: t('dataInfo.accuracy.between', { from: 50, to: 500 }), typical: '7 %', worst: t('dataInfo.accuracy.upTo', { value: 20 }) },
  { turnover: t('dataInfo.accuracy.between', { from: 5, to: 50 }), typical: '14 %', worst: t('dataInfo.accuracy.upTo', { value: 40 }) },
  { turnover: t('dataInfo.accuracy.below', { value: 5 }), typical: '40 %', worst: t('dataInfo.accuracy.factor', { value: 3 }) }
])

const SECTIONS = ['short', 'sources', 'price', 'age', 'accuracy', 'converted', 'history', 'limits'] as const
const sectionClass = 'scroll-mt-32 space-y-3 border-t border-default pt-6 first:border-t-0 first:pt-0'
const headingClass = 'font-condensed text-xl font-semibold tracking-tight text-highlighted'
const linkClass = 'text-highlighted underline decoration-(--ui-border-accented) underline-offset-4 hover:decoration-primary'

useSeoMeta({
  title: () => t('dataInfo.title'),
  description: () => t('dataInfo.subtitle')
})
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <UContainer class="space-y-1.5 py-6">
        <h1 class="font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
          {{ t('dataInfo.title') }}
        </h1>
        <p class="max-w-2xl text-sm leading-6 text-muted">
          {{ t('dataInfo.subtitle') }}
        </p>
      </UContainer>
    </section>

    <UContainer class="grid gap-x-12 gap-y-6 py-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start">
      <nav
        :aria-label="t('dataInfo.contents')"
        class="lg:sticky lg:top-32"
      >
        <ul class="flex flex-wrap gap-x-4 gap-y-1.5 text-sm lg:flex-col">
          <li
            v-for="section in SECTIONS"
            :key="section"
          >
            <a
              :href="`#${section}`"
              class="text-muted underline-offset-4 hover:text-highlighted hover:underline"
            >{{ t(`dataInfo.${section}.title`) }}</a>
          </li>
        </ul>
      </nav>

      <div class="max-w-3xl min-w-0 space-y-8 text-sm leading-6 text-toned">
        <UAlert
          v-if="demoBuild"
          color="info"
          variant="subtle"
          icon="i-lucide-flask-conical"
          :title="t('dataInfo.demoTitle')"
          :description="t('dataInfo.demoText', { date: demoFixture.date.value })"
        />

        <section
          id="short"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.short.title') }}
          </h2>
          <ul class="list-disc space-y-1.5 pl-5 marker:text-primary">
            <li
              v-for="point in shortPoints"
              :key="point"
            >
              {{ point }}
            </li>
          </ul>
        </section>

        <section
          id="sources"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.sources.title') }}
          </h2>
          <ul class="divide-y divide-default border border-default bg-elevated">
            <li
              v-for="row in sources"
              :key="row.key"
              class="space-y-1 px-4 py-3"
            >
              <p class="font-medium text-highlighted">
                {{ row.what }}
              </p>
              <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-xs leading-5">
                <dt class="text-muted">
                  {{ t('dataInfo.sources.source') }}
                </dt>
                <dd>
                  <NuxtLink
                    :to="row.url"
                    target="_blank"
                    :class="linkClass"
                  >{{ row.source }}</NuxtLink>
                </dd>
                <dt class="text-muted">
                  {{ t('dataInfo.sources.how') }}
                </dt>
                <dd>{{ row.how }}</dd>
                <dt class="text-muted">
                  {{ t('dataInfo.sources.updated') }}
                </dt>
                <dd>{{ row.updated }}</dd>
              </dl>
            </li>
          </ul>
          <p v-if="!demoBuild && recording.info.value.types.length">
            {{ t('dataInfo.sources.recorded', recording.summary.value) }}
          </p>
        </section>

        <section
          id="price"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.price.title') }}
          </h2>
          <template v-if="ggg">
            <p>{{ t('dataInfo.price.intro') }}</p>
            <ol class="list-decimal space-y-1.5 pl-5 marker:text-primary">
              <li
                v-for="step in priceSteps"
                :key="step"
              >
                {{ step }}
              </li>
            </ol>
          </template>
          <p v-else>
            {{ t('dataInfo.price.provider', { provider }) }}
          </p>
        </section>

        <section
          id="age"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.age.title') }}
          </h2>
          <p>{{ ggg ? t('dataInfo.age.ggg') : t('dataInfo.age.provider', { provider, minutes: cacheMinutes }) }}</p>
          <p>{{ t('dataInfo.age.fast') }}</p>
          <p>{{ t('dataInfo.age.reload') }}</p>
        </section>

        <section
          id="accuracy"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.accuracy.title') }}
          </h2>
          <template v-if="ggg">
            <p>{{ t('dataInfo.accuracy.intro') }}</p>
            <table class="w-full border border-default bg-elevated text-left text-xs leading-5 tabular-nums">
              <thead class="border-b border-default text-muted">
                <tr>
                  <th
                    v-for="column in ['turnover', 'typical', 'worst']"
                    :key="column"
                    scope="col"
                    class="px-3 py-2 font-medium"
                  >
                    {{ t(`dataInfo.accuracy.${column}`) }}
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-default">
                <tr
                  v-for="row in accuracyRows"
                  :key="row.turnover"
                >
                  <th
                    scope="row"
                    class="px-3 py-2 font-normal"
                  >
                    {{ row.turnover }}
                  </th>
                  <td class="px-3 py-2 text-highlighted">
                    {{ row.typical }}
                  </td>
                  <td class="px-3 py-2">
                    {{ row.worst }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p class="text-xs text-muted">
              {{ t('dataInfo.accuracy.measured') }}
            </p>
          </template>
          <p v-else>
            {{ t('dataInfo.short.accuracy') }}
          </p>
          <p>{{ t('dataInfo.accuracy.listings') }}</p>
        </section>

        <section
          id="converted"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.converted.title') }}
          </h2>
          <p>{{ t('dataInfo.converted.why') }}</p>
          <template v-if="marksConversions">
            <p>{{ t('dataInfo.converted.how') }}</p>
            <p v-if="ggg">
              {{ t('dataInfo.converted.size') }}
            </p>
            <p class="border-l-2 border-primary pl-3 text-highlighted">
              {{ t('dataInfo.converted.tip') }}
            </p>
            <p v-if="ggg">
              {{ t('dataInfo.converted.direct') }}
            </p>
            <p>{{ t('dataInfo.converted.unmarked') }}</p>
          </template>
          <p v-else>
            {{ t('dataInfo.converted.unmarkedScout', { provider }) }}
          </p>
          <p v-if="features.gggExchangeEnabled.value">
            {{ t('dataInfo.converted.arbitrage') }}
            <NuxtLink
              to="/arbitrage"
              :class="linkClass"
            >{{ t('dataInfo.converted.arbitrageLink') }}</NuxtLink>
          </p>
        </section>

        <section
          id="history"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.history.title') }}
          </h2>
          <p>{{ t('dataInfo.history.snapshots', { interval: recording.summary.value.interval }) }}</p>
          <p v-if="ggg">
            {{ t('dataInfo.history.calculated') }}
          </p>
          <p>{{ t('dataInfo.history.external', { provider }) }}</p>
          <p>{{ t('dataInfo.history.volume') }}</p>
        </section>

        <section
          id="limits"
          :class="sectionClass"
        >
          <h2 :class="headingClass">
            {{ t('dataInfo.limits.title') }}
          </h2>
          <ul class="list-disc space-y-1.5 pl-5 marker:text-primary">
            <li
              v-for="key in ['offer', 'size', 'gold']"
              :key="key"
            >
              {{ t(`dataInfo.limits.${key}`) }}
            </li>
          </ul>
          <p class="text-highlighted">
            {{ t('dataInfo.limits.advice') }}
          </p>
        </section>
      </div>
    </UContainer>
  </div>
</template>
