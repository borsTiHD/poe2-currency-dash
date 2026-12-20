import { runGggExchangeTask, type GggExchangeTaskResult } from '~~/server/utils/gggExchangeTask'
import { runWithUpstreamPriority } from '~~/server/utils/upstreamFetch'

export default defineTask<GggExchangeTaskResult>({
  meta: {
    name: 'snapshot:ggg-exchange',
    description: 'Store hourly pair data of the public GGG Currency Exchange for the recorded leagues (with backfill from the league start)'
  },
  async run(): Promise<{ result: GggExchangeTaskResult }> {
    return { result: await runWithUpstreamPriority('scheduler', () => runGggExchangeTask()) }
  }
})
