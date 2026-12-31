import type { Scale } from 'chart.js'
import type { TimeWindow } from '~/utils/chartInterval'

/** Zooming and panning along the x axis (`chartjs-plugin-zoom`), reported as a time window or null for everything. */
export function useChartZoom(options: {
  chart: () => { resetZoom: () => void } | undefined
  /** Everything there is to see. */
  bounds: Ref<TimeWindow | null>
  /** Smallest window in ms. */
  minRange: Ref<number>
  onView: (view: TimeWindow | null) => void
}) {
  const { bounds, minRange, onView } = options
  // chartjs-plugin-zoom accepts a single modifier key, so map it per platform.
  const zoomModifier = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? navigator.userAgent)
    ? 'meta' as const
    : 'ctrl' as const

  let viewTimer: ReturnType<typeof setTimeout> | null = null

  function clearTimer() {
    if (viewTimer) clearTimeout(viewTimer)
    viewTimer = null
  }

  function scheduleViewSync({ chart }: { chart: { scales: Record<string, Scale> } }) {
    clearTimer()
    viewTimer = setTimeout(() => {
      viewTimer = null
      const scale = chart.scales.x
      const full = bounds.value
      if (!scale || !full) return
      const { min, max } = scale
      const tolerance = (full.max - full.min) * 0.005
      const showsAll = Math.abs(min - full.min) <= tolerance && Math.abs(max - full.max) <= tolerance
      onView(showsAll ? null : { min, max })
    }, 150)
  }

  function resetZoom() {
    clearTimer()
    onView(null)
    options.chart()?.resetZoom()
  }

  onBeforeUnmount(clearTimer)

  const zoomOptions = computed(() => {
    const full = bounds.value
    return {
      pan: {
        enabled: true,
        mode: 'x' as const,
        modifierKey: 'shift' as const,
        onPanComplete: scheduleViewSync
      },
      limits: full
        ? { x: { min: full.min, max: full.max, minRange: Math.min(minRange.value, full.max - full.min) } }
        : {},
      zoom: {
        mode: 'x' as const,
        wheel: { enabled: true, modifierKey: zoomModifier, speed: 0.15 },
        pinch: { enabled: true },
        drag: {
          enabled: true,
          threshold: 4,
          backgroundColor: 'rgba(195,147,64,0.14)',
          borderColor: 'rgba(195,147,64,0.7)',
          borderWidth: 1
        },
        onZoomComplete: scheduleViewSync
      }
    }
  })

  return { zoomOptions, resetZoom }
}
