import { parseBoolean } from '~~/server/utils/tradeConfig'

export function resolveTrustProxy(): boolean {
  const raw: unknown = useRuntimeConfig().trustProxy
  return parseBoolean(raw, false)
}
