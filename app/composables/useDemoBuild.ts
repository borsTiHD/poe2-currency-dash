import demoFixtureIndex from '~/demo/fixture/index.json'

/** Static demo without a server (GitHub Pages): every price and history point is demo data. */
export function useDemoBuild(): boolean {
  return Boolean(useRuntimeConfig().public.demoBuild)
}

/** Fixture metadata for demo-build texts (market snapshot date and source league). */
export function useDemoFixtureInfo() {
  const { locale } = useI18n()
  return {
    date: computed(() => new Date(demoFixtureIndex.generatedAt).toLocaleDateString(locale.value)),
    league: demoFixtureIndex.sourceLeague
  }
}
