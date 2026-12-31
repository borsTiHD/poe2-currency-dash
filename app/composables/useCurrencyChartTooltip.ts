import type { CurrencyPoint, CurrencySeries } from '~~/shared/types/poe'
import type { ChartTooltipState } from '~/composables/useChartTooltip'
import type { Candle } from '~/utils/candles'
import { formatBucketRange, type BucketCoverage, type ChartBucket, type ChartTimeline } from '~/utils/chartInterval'
import {
  hasPriceRange,
  mergeTooltipNotes,
  shortNameList,
  type ChartTooltipContent,
  type ChartTooltipNote,
  type ChartTooltipRow
} from '~/utils/chartTooltip'
import { formatChange, formatChartNumber, formatTargetAmount, relativeLabel } from '~/utils/rates'

/** Content of the tooltip of `CurrencyChart`: prices, open/high/low/close, percent view and hints about the snapshots. */
export function useCurrencyChartTooltip(options: {
  props: {
    series: CurrencySeries[]
    mode: '7d' | 'history'
    targetName: string
    targetAmount?: number
    invertRate: boolean
    chartType?: 'line' | 'candles'
  }
  hovered: Ref<ChartTooltipState | null>
  /** Null while the chart shows a provider sparkline. */
  timeline: Ref<ChartTimeline | null>
  candles: Ref<Array<Map<number, Candle>>>
  sparklineTimestamps: Ref<number[]>
  percentMode: Ref<boolean>
  colorFor: (id: string, index: number) => string
  coverageFor: (start: number, end: number, point: CurrencyPoint | undefined) => BucketCoverage | null
  /** Drawn lines; those after the series are indicators. */
  datasets: Ref<Array<{ label?: string, borderColor?: unknown }>>
}) {
  const { t, locale } = useI18n()
  const { highlightedId } = useHighlightedCurrency()
  const { props, hovered, timeline, candles, sparklineTimestamps, percentMode, colorFor, coverageFor, datasets } = options

  function bucketAt(dataIndex: number): ChartBucket | undefined {
    return timeline.value?.buckets[dataIndex]
  }

  function pointAt(datasetIndex: number, dataIndex: number): CurrencyPoint | undefined {
    const bucket = bucketAt(dataIndex)
    if (!bucket) return undefined
    return timeline.value?.pointMaps[datasetIndex]?.get(bucket.start)
  }

  function candleAt(datasetIndex: number, dataIndex: number): Candle | undefined {
    const bucket = bucketAt(dataIndex)
    if (!bucket) return undefined
    return candles.value[datasetIndex]?.get(bucket.start)
  }

  /** Price behind a point of the percent view. */
  function absoluteAt(datasetIndex: number, dataIndex: number): number | null {
    const series = props.series[datasetIndex]
    if (!series) return null
    if (props.mode !== 'history') {
      return series.sparkline[dataIndex - (sparklineTimestamps.value.length - series.sparkline.length)] ?? null
    }
    const start = bucketAt(dataIndex)?.start
    return series.history.find(point => point.t === start)?.v ?? null
  }

  /** Hints about the snapshots behind a point: incomplete interval, calculated from GGG exchange hours. */
  function notesAt(datasetIndex: number, dataIndex: number): ChartTooltipNote[] {
    const bucket = bucketAt(dataIndex)
    const point = pointAt(datasetIndex, dataIndex)
    if (!bucket || !point) return []
    const notes: ChartTooltipNote[] = []
    const coverage = coverageFor(bucket.start, bucket.end, point)
    if (coverage?.forming || coverage?.partial) {
      notes.push({
        kind: coverage.forming ? 'forming' : 'partial',
        count: coverage.snapshots,
        total: Math.max(coverage.snapshots, coverage.expected)
      })
    }
    if (point.g) notes.push({ kind: 'calculated', count: point.g, total: point.n ?? 1 })
    return notes
  }

  const tooltipSubtitle = computed(() => props.invertRate
    ? t('chart.tooltipPerTarget', { amount: formatTargetAmount(props.targetAmount ?? 1), target: props.targetName })
    : t('chart.axisValueIn', { target: props.targetName }))

  function tooltipTitle(x: number, dataIndex: number): string {
    if (props.mode !== 'history') return relativeLabel(new Date(x).toISOString(), locale.value)
    const bucket = bucketAt(dataIndex)
    return bucket ? formatBucketRange(bucket.start, bucket.end, timeline.value?.interval ?? null, locale.value) : ''
  }

  return computed<ChartTooltipContent | null>(() => {
    const state = hovered.value
    const first = state?.items[0]
    if (!state || !first) return null
    const drawn = state.items.flatMap((item) => {
      const series = props.series[item.datasetIndex]
      return series ? [{ ...item, series, point: pointAt(item.datasetIndex, item.dataIndex) }] : []
    })
    const withRange = percentMode.value ? [] : drawn.filter(item => hasPriceRange(item.point, formatChartNumber))
    const single = drawn.length === 1 ? withRange[0] : undefined

    const rows = drawn.map((item): ChartTooltipRow => {
      const row = {
        key: item.series.id,
        label: item.series.name,
        image: item.series.image,
        color: props.chartType === 'candles' ? undefined : colorFor(item.series.id, item.datasetIndex)
      }
      if (percentMode.value) {
        return { ...row, value: formatChange(item.y), detail: formatChartNumber(absoluteAt(item.datasetIndex, item.dataIndex)) }
      }
      if (single) return { ...row, value: '' }
      const range = withRange.includes(item) ? item.point : undefined
      return {
        ...row,
        value: formatChartNumber(item.y),
        detail: range ? `${formatChartNumber(range.l)} – ${formatChartNumber(range.h)}` : undefined
      }
    })

    const candle = single && props.chartType === 'candles' ? candleAt(single.datasetIndex, single.dataIndex) : undefined
    const cells = single?.point && [
      { label: t('chart.tooltipOpen'), value: formatChartNumber(candle?.o ?? single.point.o) },
      { label: t('chart.tooltipHigh'), value: formatChartNumber(candle?.h ?? single.point.h) },
      { label: t('chart.tooltipLow'), value: formatChartNumber(candle?.l ?? single.point.l) },
      { label: t('chart.tooltipClose'), value: formatChartNumber(single.point.v), strong: true }
    ]

    const columns = percentMode.value
      ? { value: t('chart.tooltipChange'), detail: t('chart.tooltipPrice') }
      : withRange.length && !single
        ? { value: t('chart.tooltipClose'), detail: t('chart.tooltipLowHigh') }
        : undefined

    const notes = mergeTooltipNotes(drawn.map(item => ({
      name: item.series.name,
      notes: notesAt(item.datasetIndex, item.dataIndex)
    }))).map((note) => {
      const text = t(`chart.tooltipNotes.${note.kind}`, { count: note.count, total: note.total })
      return note.names.length ? `${text} (${shortNameList(note.names)})` : text
    })

    return {
      title: tooltipTitle(first.x, first.dataIndex),
      subtitle: tooltipSubtitle.value,
      rows,
      columns,
      cells,
      notes,
      extraRows: state.items.filter(item => item.datasetIndex >= props.series.length).map((item) => {
        const dataset = datasets.value[item.datasetIndex]
        return {
          key: String(item.datasetIndex),
          label: dataset?.label ?? '',
          value: formatChartNumber(item.y),
          color: typeof dataset?.borderColor === 'string' ? dataset.borderColor : undefined
        }
      }),
      focusKey: props.series[state.nearest]?.id,
      highlightKey: rows.some(row => row.key === highlightedId.value) ? highlightedId.value ?? undefined : undefined
    }
  })
}
