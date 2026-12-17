import { parseBoolean } from '~~/server/utils/tradeConfig'

export function resolveServerInfoEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().serverInfo?.enabled
  return parseBoolean(raw, true)
}
