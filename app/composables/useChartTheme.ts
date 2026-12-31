import { CHART_COLORS } from '~/utils/chartOptions'

/** Colors of the charts for the active color mode. */
export function useChartTheme() {
  const colorMode = useColorMode()
  const isDark = computed(() => colorMode.value === 'dark')
  const colors = computed(() => CHART_COLORS[isDark.value ? 'dark' : 'light'])
  return { isDark, colors }
}
